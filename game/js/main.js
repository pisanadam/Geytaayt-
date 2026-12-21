// GEÇİÖREN — tüm Keçiören'in gerçek harita ve yükseklik verisiyle kurulduğu özgün açık dünya oyunu.
// Harita: © OpenStreetMap katkıcıları (ODbL) · Yükseklik: SRTM (AWS Terrain Tiles)
import * as THREE from 'three';
import { World, CHUNK, clamp, lerp, angDiff, hash, pip, closestOnSeg } from './world.js';
import { groundTextures, facadeAtlas, roofTextures, shopSignAtlas } from './textures.js';
import { Terrain } from './terrain.js';
import { Buildings } from './buildings.js';
import { Props } from './props.js';
import { SkySystem } from './sky.js';
import { makePost } from './post.js';
import { Traffic, headMat } from './vehicles.js';
import { Pedestrians, makePerson, animate } from './people.js';

const $ = (id) => document.getElementById(id);
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const loadbar = $('loadbar'), loadtxt = $('loadtxt');
const progress = (p, t) => { loadbar.style.width = (p * 100).toFixed(0) + '%'; if (t) loadtxt.textContent = t; };
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- tam ekran
// yükleme sırasında da çalışsın diye en başta kurulur; sonradan tanımlanan hiçbir şeye dayanmaz
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
function fsSay(s) { if ($('hud').hidden) loadtxt.textContent = s.replace('\n', ' '); else toast(s, 2.6); }
async function toggleFullscreen() {
  const root = document.documentElement, req = root.requestFullscreen || root.webkitRequestFullscreen;
  try {
    if (fsEl()) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); fsSync(); return; }
    if (!req) return fsSay('Bu cihaz tam ekranı\ndesteklemiyor');
    if (document.fullscreenEnabled === false && !document.webkitFullscreenEnabled) return fsSay('Tam ekrana burada izin yok:\noyunu ayrı sekmede aç');
    await req.call(root, { navigationUI: 'hide' }); fsSync();
    if (IS_TOUCH) screen.orientation?.lock?.('landscape')?.catch?.(() => {});
    else if (!$('hud').hidden && $('bigmapwrap').hidden) document.querySelector('#app canvas')?.requestPointerLock?.()?.catch?.(() => {});
  } catch (e) { fsSay('Tam ekrana geçilemedi'); }
}
const fsSync = () => document.documentElement.classList.toggle('isfs', !!fsEl());
document.addEventListener('fullscreenchange', fsSync); document.addEventListener('webkitfullscreenchange', fsSync);
// tıklamadan sonra odak düğmede kalırsa Boşluk tuşu onu yeniden tetikler
document.querySelectorAll('.fsb').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); toggleFullscreen(); }));
addEventListener('keydown', (e) => { if (e.code === 'KeyO' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleFullscreen(); });

// ---------------------------------------------------------------- kalite
const PRESETS = {
  low: { lq: true, farStep: 120, pr: 1, shadows: false, shadowMap: 1024, shadowRange: 50, post: false, smaa: false, ao: false, terrainN: 32, maskFar: 128, maskNear: 512, viewR: 750, detailR: 130, treeR: 260, treeDensity: 0.35, fog: 0.0017, cars: 14, peds: 14, parked: 10, atlas: 128 },
  medium: { farStep: 90, pr: 1.25, shadows: true, shadowMap: 2048, shadowRange: 85, post: true, smaa: true, ao: false, terrainN: 48, maskFar: 256, maskNear: 512, viewR: 1300, detailR: 300, treeR: 600, treeDensity: 0.75, fog: 0.00095, cars: 26, peds: 26, parked: 22, atlas: 256 },
  high: { farStep: 60, pr: 1.5, shadows: true, shadowMap: 4096, shadowRange: 130, post: true, smaa: true, ao: true, terrainN: 64, maskFar: 256, maskNear: 1024, viewR: 1900, detailR: 420, treeR: 950, treeDensity: 1, fog: 0.0006, cars: 38, peds: 40, parked: 30, atlas: 256 },
  ultra: { farStep: 60, pr: 2, shadows: true, shadowMap: 4096, shadowRange: 160, post: true, smaa: true, ao: true, terrainN: 64, maskFar: 512, maskNear: 1024, viewR: 2600, detailR: 600, treeR: 1300, treeDensity: 1.15, fog: 0.00045, cars: 46, peds: 52, parked: 36, atlas: 256 },
};
// grafik birimi: yazılımsal çizim (donanım hızlandırma kapalı) ise en düşük ayar
const GPU = (() => { try { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return ''; const e = gl.getExtension('WEBGL_debug_renderer_info'); const r = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); return r; } catch (e) { return ''; } })();
const SOFT_GPU = /swiftshader|llvmpipe|softpipe|basic render|microsoft basic/i.test(GPU);
let qName = IS_TOUCH || SOFT_GPU ? 'low' : 'medium', userChoseQ = false;
try { const u = localStorage.getItem('geciorenQ'); if (u) { qName = u; userChoseQ = true; } else qName = localStorage.getItem('geciorenAutoQ') || qName; } catch (e) {}
const qp = new URLSearchParams(location.search).get('q'); if (qp && PRESETS[qp]) { qName = qp; userChoseQ = true; }
if (!PRESETS[qName]) qName = 'medium';
const qBox = $('quality'); qBox.hidden = false;
const markQ = () => qBox.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.q === qName));
markQ();
qBox.onclick = (e) => {
  const q = e.target.dataset?.q; if (!q || q === qName) return;
  try { localStorage.setItem('geciorenQ', q); } catch (err) {}
  location.hash = ''; location.search = '?q=' + q;
};
const Q = PRESETS[qName];

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: !Q.post, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pr));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = Q.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
// eşzamanlı derleme hatası sorgusu paralel gölgelendirici derlemesini bloke eder (hata ayıklamada ?debug ile açılır)
renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug');
$('app').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 30000);

// ---------------------------------------------------------------- veri
progress(0.02, 'Harita indiriliyor…');
const world = await World.load('data/', progress);
progress(0.52, 'Dokular üretiliyor…'); await tick();
const GT = groundTextures(IS_TOUCH ? 256 : 512);
const FA = facadeAtlas(Q.atlas);
const RT = roofTextures(256);
const SIGNS = shopSignAtlas();
progress(0.6, 'Gökyüzü kuruluyor…'); await tick();
const sky = new SkySystem(renderer, scene, Q);
const terrain = new Terrain(world, scene, Q, GT);
const buildings = new Buildings(world, scene, Q, FA, RT, SIGNS);
const props = new Props(world, scene, Q);
const traffic = new Traffic(world, scene, Q);
const peds = new Pedestrians(world, scene, Q);
traffic.peds = peds.list;
const post = makePost(renderer, scene, camera, Q);

// ---------------------------------------------------------------- parodi marka tabelaları
const BRAND = {
  'BİN': { bg: '#1d8a4e', fg: '#ffffff', border: '#f4d23c', label: 'BİN', sub: 'İNDİRİM MARKETİ', brand: 1 },
  'A102': { bg: '#6b2d91', fg: '#ffe25a', border: '#ffffff', label: 'A102', sub: 'HER GÜN UCUZ', brand: 1 },
  'ŞAK': { bg: '#0f8c96', fg: '#ffffff', border: '#ff7a2f', label: 'ŞAK', sub: 'ŞAŞIRTAN FİYAT', brand: 1 },
  'Migroz': { bg: '#e36b1c', fg: '#fff', label: 'Migroz', brand: 1 }, 'KarfurSA': { bg: '#1b3c8c', fg: '#fff', label: 'KarfurSA', brand: 1 },
  'Yıldızbaks': { bg: '#0b4a35', fg: '#fff', label: 'Yıldızbaks Kahve', brand: 1 }, 'Dominoz Pizza': { bg: '#0d4f8c', fg: '#fff', border: '#e31837', label: 'Dominoz Pizza', brand: 1 },
};
const SIGNKINDS = new Set(['supermarket', 'convenience', 'pharmacy', 'bakery', 'restaurant', 'fast_food', 'cafe', 'bank', 'clothes', 'shoes', 'butcher', 'greengrocer',
  'mobile_phone', 'electronics', 'hardware', 'furniture', 'jewelry', 'hairdresser', 'optician', 'pastry', 'confectionery', 'kiosk', 'books', 'stationery',
  'department_store', 'variety_store', 'car_repair', 'beauty', 'florist', 'cosmetics', 'chemist', 'nuts', 'dairy', 'general', 'bag', 'post_office', 'ice_cream', 'car', 'tailor', 'dry_cleaning']);
function signStyle(p) {
  if (!p.n || !SIGNKINDS.has(p.k)) return null;
  if (BRAND[p.n]) return BRAND[p.n];
  if (p.k === 'pharmacy') return { bg: '#ffffff', fg: '#d4101e', label: 'E  ' + p.n.replace(/ eczanesi$/i, '').toLocaleUpperCase('tr') + ' ECZANESİ' };
  if (p.k === 'bakery' || p.k === 'pastry') return { bg: '#6d3f1c', fg: '#ffe9b0', label: p.n.toLocaleUpperCase('tr') };
  if (['restaurant', 'fast_food', 'cafe'].includes(p.k)) return { bg: '#8b1a1a', fg: '#fff4d6', label: p.n };
  if (p.k === 'bank') return { bg: '#0d3b66', fg: '#fff', label: p.n };
  return { bg: '#222', fg: '#ffd84a', label: p.n };
}
const poiByChunk = new Map();
for (const p of world.pois) { const [cx, cz] = world.chunkOf(p.x, p.z); const k = world.ckey(cx, cz); let a = poiByChunk.get(k); if (!a) poiByChunk.set(k, a = []); a.push(p); }

// ---------------------------------------------------------------- akış (streaming)
const chunks = new Map();
const tileSet = new Set(world.meta.tiles.map(([i, j]) => i + '_' + j));
const tileLoaded = new Set();
const TPC = world.meta.tile / CHUNK;
function tileReady(cx, cz) { const k = Math.floor(cx / TPC) + '_' + Math.floor(cz / TPC); return !tileSet.has(k) || tileLoaded.has(k); }
function requestTiles(x, z) {
  for (const k of world.tilesFor(x, z, Q.viewR + 900)) if (!world.tileState.has(k)) world.loadTile(k).then(() => tileLoaded.add(k));
}
let jobs = [], lastPlan = -1;
function plan(px, pz) {
  jobs = [];
  const R = Q.viewR, n = Math.ceil(R / CHUNK) + 1;
  const [pcx, pcz] = world.chunkOf(px, pz);
  for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
    const cx = pcx + dx, cz = pcz + dz; if (cx < 0 || cz < 0 || cx >= world.CW || cz >= world.CH) continue;
    const ccx = world.X0 + (cx + 0.5) * CHUNK, ccz = world.Z0 + (cz + 0.5) * CHUNK;
    const d = Math.max(0, Math.hypot(ccx - px, ccz - pz) - CHUNK * 0.7);
    const k = world.ckey(cx, cz); const c = chunks.get(k);
    if (d > R) continue;
    if (!tileReady(cx, cz) || !tileReady(cx + 1, cz) || !tileReady(cx - 1, cz) || !tileReady(cx, cz + 1) || !tileReady(cx, cz - 1)) continue;
    const near = d < Q.detailR;
    if (!c || !c.terr) { jobs.push({ d, k, cx, cz, t: 'terr' }); continue; }
    if (near && c.terr.maskRes !== Q.maskNear) jobs.push({ d: d + 5, k, cx, cz, t: 'mask' });
    if (!c.bld || (near && !c.bldDetail) || (!near && c.bldDetail && d > Q.detailR + 150)) jobs.push({ d: d + 2, k, cx, cz, t: 'bld', detail: near });
    const pl = near ? 2 : d < Q.treeR ? 1 : 0;
    if (c.propsLevel !== pl && !(c.propsLevel === 2 && pl === 1 && d < Q.detailR + 150)) jobs.push({ d: d + 8, k, cx, cz, t: 'props', level: pl });
    if (near && !c.signs) jobs.push({ d: d + 10, k, cx, cz, t: 'signs' });
  }
  jobs.sort((a, b) => a.d - b.d);
  // boşalt
  for (const [k, c] of chunks) {
    const ccx = world.X0 + (c.cx + 0.5) * CHUNK, ccz = world.Z0 + (c.cz + 0.5) * CHUNK;
    if (Math.hypot(ccx - px, ccz - pz) > R + 450) unload(k, c);
    else if (c.signs && Math.hypot(ccx - px, ccz - pz) > Q.detailR + 300) { buildings.dispose(c.signs); c.signs = null; }
  }
}
function unload(k, c) {
  if (active && active.j.k === k) active = null; // yarım kalan işi bırak
  if (c.terr) terrain.dispose(c.terr, c.cx, c.cz);
  if (c.bld) buildings.dispose(c.bld);
  if (c.props) props.dispose(c.props);
  if (c.signs) buildings.dispose(c.signs);
  chunks.delete(k);
}
// planlamadan sonra durum değişmiş olabilir: iş hâlâ gerekli mi?
function needed(j, c) {
  if (j.t === 'terr') return !c || !c.terr;
  if (!c || !c.terr) return false;
  if (j.t === 'mask') return c.terr.maskRes !== Q.maskNear;
  if (j.t === 'bld') return !c.bld || c.bldDetail !== j.detail;
  if (j.t === 'props') return c.propsLevel !== j.level;
  return !c.signs;
}
// eski sürüm yenisi hazır olana kadar görünür kalır
function finishJob(j, res) {
  const c = chunks.get(j.k);
  if (j.t === 'terr') c.terr = res;
  else if (j.t === 'bld') { if (c.bld) buildings.dispose(c.bld); c.bld = res; c.bldDetail = j.detail; }
  else { if (c.props) props.dispose(c.props); c.props = res; c.propsLevel = j.level; }
}
function runJob(j) {
  let c = chunks.get(j.k); if (!c) chunks.set(j.k, c = { cx: j.cx, cz: j.cz });
  if (j.t === 'terr') active = { j, it: terrain.buildIter(j.cx, j.cz, j.d < Q.detailR ? Q.maskNear : Q.maskFar, ctl) };
  else if (j.t === 'mask') terrain.upgradeMask(c.terr, j.cx, j.cz, Q.maskNear);
  else if (j.t === 'bld') active = { j, it: buildings.buildIter(world.bchunks.get(j.k) || [], j.detail, ctl) };
  else if (j.t === 'props') {
    if (j.level) active = { j, it: props.buildIter(j.cx, j.cz, j.level, ctl) };
    else { if (c.props) props.dispose(c.props); c.props = null; c.propsLevel = 0; }
  } else if (j.t === 'signs') c.signs = buildings.poiSigns(poiByChunk.get(j.k) || [], signStyle);
}
// büyük işler (bina/donatı) üreteçtir: bütçe dolunca durur, sonraki karede kaldığı yerden sürer
let active = null;
const ctl = { until: 0 };
function stream(px, pz, budgetMs) {
  const t0 = performance.now(); ctl.until = t0 + budgetMs;
  if (t0 - lastPlan > 350) { requestTiles(px, pz); plan(px, pz); lastPlan = t0; }
  for (;;) {
    if (!active && performance.now() > ctl.until) return;
    const j = active ? active.j : jobs.shift();
    if (!j) return;
    try {
      if (active) {
        const r = active.it.next();
        if (!r.done) return;
        active = null; finishJob(j, r.value);
      } else if (needed(j, chunks.get(j.k)) && !gaveUp(j)) runJob(j);
    } catch (e) {
      // yarım işi bırak; aynı parça art arda hata verirse bir süre denenmez (her karede takılmasın)
      active = null; const f = failed.get(j.k + j.t); failed.set(j.k + j.t, { n: (f ? f.n : 0) + 1, t: performance.now() });
      console.error('[akış] ' + j.t + ' ' + j.k, e);
    }
    if (!active && (!jobs.length || performance.now() > ctl.until)) return;
  }
}
const failed = new Map();
const gaveUp = (j) => { const f = failed.get(j.k + j.t); return !!f && f.n >= 2 && performance.now() - f.t < 15000; };

// ---------------------------------------------------------------- oyuncu
const player = { x: 0, z: 0, y: 0, vy: 0, heading: 0, onGround: true, vehicle: null, money: 500, speed: 0, wanted: 0 };
player.mesh = makePerson({ seed: 0.4242, female: false, height: 1.78, skin: '#d9a77f', hair: '#16100c', top: '#2b4770', inner: '#d9d5cb', bottom: '#34466a', shoe: '#e8e8e8' });
scene.add(player.mesh);
// başlangıç: FTZ AVM önü
let spawn = world.pois.find((p) => /ftz/i.test(p.n || '')) || world.pois.find((p) => p.k === 'mall') || { x: 0, z: 0 };
player.x = spawn.x; player.z = spawn.z;
// AVM yakınında, aracın sığacağı düzgün bir cadde kenarı bul
function findSpawn() {
  const okT = new Set(['secondary', 'tertiary', 'residential', 'unclassified', 'primary']);
  const clear = (x, z, r) => { for (let a = 0; a < 8; a++) if (world.insideBuilding(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false; return !world.insideBuilding(x, z); };
  const cands = world.nodesNear(spawn.x, spawn.z, 500).sort((a, b) => Math.hypot(a.x - spawn.x, a.z - spawn.z) - Math.hypot(b.x - spawn.x, b.z - spawn.z));
  for (const n of cands) for (const e of n.e) {
    const r = e.road; if (!okT.has(r.t) || r.w < 7 || r.br || r.tu) continue;
    const dx = e.to.x - n.x, dz = e.to.z - n.z, L = Math.hypot(dx, dz); if (L < 30) continue;
    const ux = dx / L, uz = dz / L, rx = -uz, rz = ux, side = r.o ? 1 : 1;
    const t = 14, off = r.w / 2 - 1.15;
    const cx = n.x + ux * t + rx * off * side, cz = n.z + uz * t + rz * off * side;
    const px = n.x + ux * (t - 5) + rx * (r.w / 2 + 1.6), pz = n.z + uz * (t - 5) + rz * (r.w / 2 + 1.6);
    if (!clear(cx, cz, 2.6) || !clear(px, pz, 1) || world.nearestRoad(cx, cz, 3, (q) => q !== r && q.drive && q.w > 4)?.d < -1) continue;
    return { car: [cx, cz, Math.atan2(-ux, -uz)], p: [px, pz, Math.atan2(-ux, -uz)] };
  }
  return null;
}

// ---------------------------------------------------------------- ilk yükleme
progress(0.64, 'Mahalle inşa ediliyor…');
requestTiles(player.x, player.z);
await Promise.all(world.tilesFor(player.x, player.z, Q.detailR + 600).map((k) => world.loadTile(k).then(() => tileLoaded.add(k))));
plan(player.x, player.z);
{
  const total = jobs.filter((j) => j.d < Q.detailR + 250).length || 1; let done = 0;
  while (jobs.length && jobs[0].d < Q.detailR + 250) {
    const t0 = performance.now();
    while (jobs.length && jobs[0].d < Q.detailR + 250 && performance.now() - t0 < 60) { runJob(jobs.shift()); done++; }
    progress(0.64 + 0.32 * done / total, `Mahalle inşa ediliyor… ${done}/${total}`);
    await tick();
  }
}
// başlangıç noktası ve arabası
{
  const sp = findSpawn();
  if (sp) {
    [player.x, player.z, player.heading] = sp.p;
    const v = traffic.add('sedan', '#7a1018', ...sp.car); v.place(0); v.parked = 'start';
  } else { const n = world.nearestNode(spawn.x, spawn.z, 800) || world.gnodeArr[0]; player.x = n.x; player.z = n.z; }
  player.y = world.ground(player.x, player.z);
}

// ---------------------------------------------------------------- girdi
const keys = {};
const input = { run: false, jump: false, brake: false };
let camYaw = 0, camPitch = 0.22, camDist = 5.5, lastLook = -10, now = 0, timeScale = 1;
let gameMin = 13 * 60, weather = 0.15, weatherT = 0.15, headlights = false;
addEventListener('keydown', (e) => {
  if (e.repeat) return; keys[e.code] = true;
  if (!started) return;
  if (e.code === 'KeyF' || e.code === 'Enter') toggleVehicle();
  if (e.code === 'KeyM') toggleMap();
  if (e.code === 'KeyH') honk();
  if (e.code === 'KeyL') { headlights = !headlights; toast(headlights ? 'Farlar açık' : 'Farlar kapalı', 1); }
  if (e.code === 'KeyC') camDist = camDist > 8 ? 4 : camDist > 5 ? 9 : 6;
  if (e.code === 'KeyT') { gameMin = (gameMin + 60) % 1440; sky.lastEnv = -1e9; toast('Saat ' + clockStr(), 1); }
  if (e.code === 'KeyY') { weatherT = weatherT > 0.5 ? 0.1 : 0.85; toast(weatherT > 0.5 ? 'Hava kapanıyor' : 'Hava açılıyor', 1.2); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const canvas = renderer.domElement;
canvas.addEventListener('click', () => { if (!IS_TOUCH && started && $('bigmapwrap').hidden) canvas.requestPointerLock?.()?.catch?.(() => {}); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) { camYaw -= e.movementX * 0.0023; camPitch = clamp(camPitch + e.movementY * 0.0019, -0.4, 1.25); lastLook = now; }
});
addEventListener('wheel', (e) => { if ($('bigmapwrap').hidden) camDist = clamp(camDist + Math.sign(e.deltaY) * 0.8, 2.5, 18); }, { passive: true });
const joy = { id: null, x: 0, y: 0, cx: 0, cy: 0 }, look = { id: null, x: 0, y: 0 };
if (IS_TOUCH) {
  $('touch').hidden = false;
  const J = $('joy'), K = $('joyknob');
  J.addEventListener('touchstart', (e) => { const t = e.changedTouches[0], r = J.getBoundingClientRect(); joy.id = t.identifier; joy.cx = r.left + r.width / 2; joy.cy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) { let dx = t.clientX - joy.cx, dy = t.clientY - joy.cy; const l = Math.hypot(dx, dy); if (l > 56) { dx *= 56 / l; dy *= 56 / l; } joy.x = dx / 56; joy.y = dy / 56; K.style.transform = `translate(${dx}px,${dy}px)`; }
      else if (t.identifier === look.id) { camYaw -= (t.clientX - look.x) * 0.006; camPitch = clamp(camPitch + (t.clientY - look.y) * 0.004, -0.4, 1.25); look.x = t.clientX; look.y = t.clientY; lastLook = now; }
    }
  }, { passive: false });
  const endT = (e) => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; K.style.transform = ''; } if (t.identifier === look.id) look.id = null; } };
  addEventListener('touchend', endT); addEventListener('touchcancel', endT);
  canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (look.id === null) { look.id = t.identifier; look.x = t.clientX; look.y = t.clientY; } e.preventDefault(); }, { passive: false });
  const btn = (id, down, up) => { const b = $(id); b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); down(); }, { passive: false }); b.addEventListener('touchend', (e) => { e.preventDefault(); up && up(); }); };
  btn('tbF', () => toggleVehicle()); btn('tbM', () => toggleMap()); btn('tbH', () => honk());
  btn('tbJ', () => { input.jump = true; }, () => { input.jump = false; });
  btn('tbB', () => { input.brake = true; }, () => { input.brake = false; });
  btn('tbR', () => { input.run = !input.run; $('tbR').style.background = input.run ? 'rgba(127,224,127,.6)' : ''; });
}
function axes() {
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyA || keys.ArrowLeft) s -= 1; if (keys.KeyD || keys.ArrowRight) s += 1;
  if (joy.id !== null) { f -= joy.y; s += joy.x; }
  return [clamp(f, -1, 1), clamp(s, -1, 1)];
}

// ---------------------------------------------------------------- ses
let actx = null, eng = null, noiseBuf = null, skid = null, amb = null;
function audio() {
  if (actx) { actx.resume?.(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const master = actx.createGain(); master.gain.value = 0.7; master.connect(actx.destination); actx.master = master;
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.5; }
    // motor
    const o1 = actx.createOscillator(), o2 = actx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square';
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 2;
    const g = actx.createGain(); g.gain.value = 0;
    const g2 = actx.createGain(); g2.gain.value = 0.35;
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
    eng = { o1, o2, f, g };
    // lastik
    const ns = actx.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 3;
    const sg = actx.createGain(); sg.gain.value = 0; ns.connect(bp); bp.connect(sg); sg.connect(master); ns.start(); skid = sg;
    // şehir uğultusu
    const an = actx.createBufferSource(); an.buffer = noiseBuf; an.loop = true;
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const ag = actx.createGain(); ag.gain.value = 0.05; an.connect(lp); lp.connect(ag); ag.connect(master); an.start(); amb = ag;
  } catch (e) { actx = null; }
}
function beep(freq, dur, type = 'square', vol = 0.1, delay = 0) {
  if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.value = freq;
  const t = actx.currentTime + delay; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(actx.master); o.start(t); o.stop(t + dur + 0.05);
}
function thump(vol = 0.5) {
  if (!actx) return; const s = actx.createBufferSource(); s.buffer = noiseBuf; const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
  const g = actx.createGain(); g.gain.setValueAtTime(vol, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.4);
  s.connect(f); f.connect(g); g.connect(actx.master); s.start(); s.stop(actx.currentTime + 0.5);
}
function honk() { if (player.vehicle) { beep(370, 0.4, 'square', 0.07); beep(440, 0.4, 'square', 0.06); scareNear(player.x, player.z, 25); } }

// ---------------------------------------------------------------- yardımcılar
let toastT = 0;
function toast(s, dur = 2.2) { const t = $('toast'); t.textContent = s; t.style.opacity = 1; toastT = dur; }
const clockStr = () => { const h = Math.floor(gameMin / 60) % 24, m = Math.floor(gameMin % 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
function scareNear(x, z, R) { for (const pd of peds.list) if (Math.hypot(pd.x - x, pd.z - z) < R) pd.flee = 4; }

function collide(obj, r = 0.4) {
  let hit = null;
  const pts = obj.T ? (() => { const [fx, fz] = obj.fwd(), o = obj.T.L / 2 - obj.T.W / 2; return [[fx * o, fz * o], [0, 0], [-fx * o, -fz * o]]; })() : [[0, 0]];
  const rr = obj.T ? obj.T.W / 2 + 0.05 : r;
  for (let it = 0; it < 2; it++) for (const [ox, oz] of pts) {
    const x = obj.x + ox, z = obj.z + oz;
    const seen = new Set();
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const b of world.buildingsNear(x + dx * rr * 2, z + dz * rr * 2)) {
      if (seen.has(b)) continue; seen.add(b);
      if (x < b.minx - rr || x > b.maxx + rr || z < b.minz - rr || z > b.maxz + rr) continue;
      if (obj.y > b.top - 0.3) continue;
      const p = b.p, n = p.length / 2, inside = pip(x, z, p);
      let bd = 1e9, bx = 0, bz = 0;
      for (let i = 0; i < n; i++) { const [qx, qz] = closestOnSeg(x, z, p[i * 2], p[i * 2 + 1], p[((i + 1) % n) * 2], p[((i + 1) % n) * 2 + 1]); const d = Math.hypot(x - qx, z - qz); if (d < bd) { bd = d; bx = qx; bz = qz; } }
      if (inside || bd < rr) {
        let nx = x - bx, nz = z - bz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; if (inside) { nx = -nx; nz = -nz; }
        const push = inside ? bd + rr : rr - bd; obj.x += nx * push; obj.z += nz * push; hit = { nx, nz };
      }
    }
  }
  obj.x = clamp(obj.x, world.X0 + 30, world.X1 - 30); obj.z = clamp(obj.z, world.Z0 + 30, world.Z1 - 30);
  return hit;
}

// ---------------------------------------------------------------- araca bin/in
function toggleVehicle() {
  if (player.vehicle) {
    const v = player.vehicle;
    if (Math.abs(v.speed) > 5) { toast('Önce yavaşla!', 1); return; }
    const [fx, fz] = v.fwd(); let ex = v.x + fz * (v.T.W / 2 + 0.8), ez = v.z - fx * (v.T.W / 2 + 0.8);
    if (world.insideBuilding(ex, ez)) { ex = v.x - fz * (v.T.W / 2 + 0.8); ez = v.z + fx * (v.T.W / 2 + 0.8); }
    player.x = ex; player.z = ez; player.y = world.ground(ex, ez, v.y + 1); player.vehicle = null; v.player = false; v.vx = v.vz = 0; v.speed = 0; v.brake = false;
    v.parked = v.parked || 'player';
    player.mesh.visible = true; $('speedo').hidden = true; camDist = 5.5; headSpot.intensity = 0;
    return;
  }
  let best = null, bd = 6.5;
  for (const v of traffic.list) { const d = Math.hypot(v.x - player.x, v.z - player.z); if (d < bd) { bd = d; best = v; } }
  if (!best) return;
  if (best.ai) {
    const [fx, fz] = best.fwd();
    const pd = peds.spawn(0, 0, [best.x + fz * 2.4, best.z - fx * 2.4]);
    if (pd) { pd.flee = 6; pd.speed = 2.4; }
    toast(best.type === 'taxi' ? '“Abi taksimetre açık ama…”' : best.type === 'bus' ? '“Bu hat Etlik’e gitmiyor!”' : pick(['“Hayırdır kardeşim?!”', '“Arabam! Polis çağırıyorum!”', '“Bırak bırak, al senin olsun”']), 2);
    best.ai = null; player.wanted = Math.min(3, player.wanted + 1);
  }
  if (best.parked) { traffic.parkSlots.delete(best.parked); best.parked = null; }
  player.vehicle = best; best.player = true; best.vx = -Math.sin(best.heading) * best.speed; best.vz = -Math.cos(best.heading) * best.speed;
  player.mesh.visible = false; $('speedo').hidden = false; camDist = best.type === 'bus' ? 15 : best.type === 'van' ? 11 : 8.5;
  audio();
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// far spotu (oyuncu aracı)
// far ışığı sahnede hep var, yalnız şiddeti değişir: görünürlüğü değiştirmek ışık sayısını değiştirip tüm gölgelendiricileri yeniden derletir
const headSpot = new THREE.SpotLight('#fff1d8', 0, 80, 0.5, 0.5, 1.6);
scene.add(headSpot, headSpot.target);

// ---------------------------------------------------------------- görevler + GPS
const missionEl = $('mission');
const DEST = new Set(['supermarket', 'pharmacy', 'bakery', 'mall', 'school', 'hospital', 'place_of_worship', 'restaurant', 'fast_food', 'cafe', 'marketplace', 'townhall', 'post_office', 'bank', 'park', 'police', 'library', 'cinema', 'clinic', 'kindergarten', 'fuel', 'college', 'university']);
const dests = world.pois.filter((p) => p.n && DEST.has(p.k) && world.inWorld(p.x, p.z));
const JOBS = [
  (d) => `Simitçi Cemal'in tablasını <b>${d}</b> önüne yetiştir.`,
  (d) => `Teyzenin unuttuğu poşetleri <b>${d}</b>'e götür.`,
  (d) => `Mahallenin maç topu <b>${d}</b> civarında kalmış, git al.`,
  (d) => `Dayın <b>${d}</b> önünde bekliyor, geç kalma.`,
  (d) => `Kuzenin düğün davetiyelerini <b>${d}</b>'e bırak.`,
  (d) => `Komşunun kargosu yanlışlıkla <b>${d}</b>'e gitmiş, oradan al.`,
  (d) => `Annen akşama ekmek istedi: <b>${d}</b> taraflarına uğra.`,
  (d) => `Eski bir arkadaşın <b>${d}</b> önünde seni bekliyor.`,
];
let mission = null, gps = null, gpsT = 0, waypoint = null;
const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 80, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
const ring = new THREE.Mesh(new THREE.TorusGeometry(4, 0.25, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd84a', toneMapped: false }));
scene.add(beam, ring); beam.visible = ring.visible = false;
function newMission() {
  let d = null;
  for (let i = 0; i < 80; i++) { const c = pick(dests); const dist = Math.hypot(c.x - player.x, c.z - player.z); if (dist > 350 && dist < 1800) { d = c; break; } }
  if (!d) d = pick(dests);
  const n = world.nearestNode(d.x, d.z, 400); const tx = n ? n.x : d.x, tz = n ? n.z : d.z;
  const dist = Math.hypot(tx - player.x, tz - player.z);
  mission = { x: tx, z: tz, name: d.n, text: pick(JOBS)(escapeHtml(d.n)), time: 40 + dist / 6.5, reward: Math.round(60 + dist * 0.3) };
  setTarget(tx, tz);
}
function setTarget(x, z) { gps = world.route(player.x, player.z, x, z); gpsT = 0; beam.visible = ring.visible = true; beam.position.set(x, world.ground(x, z) + 40, z); ring.position.set(x, world.ground(x, z) + 0.3, z); }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function missionUI() {
  if (!mission) { missionEl.innerHTML = waypoint ? `<div class="t">GPS</div>Hedefe ${fmtD(Math.hypot(waypoint.x - player.x, waypoint.z - player.z))}` : ''; return; }
  const dist = Math.hypot(mission.x - player.x, mission.z - player.z);
  const t = Math.max(0, mission.time), mm = Math.floor(t / 60), ss = Math.floor(t % 60).toString().padStart(2, '0');
  missionEl.innerHTML = `<div class="t">GÖREV · ₺${mission.reward}</div>${mission.text}<br><span class="tm">${mm}:${ss}</span> · ${fmtD(dist)}`;
}
const fmtD = (d) => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';

// ---------------------------------------------------------------- mini harita
const mini = $('minimap'), mctx = mini.getContext('2d');
const RCOL = { motorway: '#e8a04a', trunk: '#e8b860', primary: '#f0d070', secondary: '#f4f0e0', tertiary: '#e8e4d8', residential: '#cfcac0', unclassified: '#cfcac0', service: '#aaa59c', living_street: '#cfcac0', pedestrian: '#9a9488', footway: '#8a8478', steps: '#8a8478', path: '#8a7a60', track: '#8a7a60', cycleway: '#8a6a60' };
function drawMinimap() {
  const W = mini.width, S = W / 2 / (player.vehicle ? 240 : 150);
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.fillStyle = '#3a3f3a'; mctx.fillRect(0, 0, W, W);
  mctx.setTransform(S, 0, 0, S, W / 2, W / 2);
  mctx.rotate(camYaw); mctx.translate(-player.x, -player.z);
  const R = W / 2 / S * 1.45;
  // alanlar
  const [pcx, pcz] = world.chunkOf(player.x, player.z), seenA = new Set();
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (const a of world.agrid.get(world.ckey(pcx + dx, pcz + dz)) || []) {
    if (seenA.has(a)) continue; seenA.add(a);
    const col = { park: '#4e6e3c', grass: '#56703f', wood: '#3f5a32', water: '#3b6a8a', cem: '#4f6640', pitch: '#4e7a3c', school: '#5a554a', hosp: '#5a4a4a', parking: '#4a4a48' }[a.k]; if (!col) continue;
    mctx.beginPath(); mctx.moveTo(a.p[0], a.p[1]); for (let i = 2; i < a.p.length; i += 2) mctx.lineTo(a.p[i], a.p[i + 1]); mctx.closePath(); mctx.fillStyle = col; mctx.fill();
  }
  // binalar
  mctx.fillStyle = '#5c5a56';
  const seenB = new Set();
  for (let gz = Math.floor((player.z - R - world.Z0) / 25); gz <= Math.floor((player.z + R - world.Z0) / 25); gz++)
    for (let gx = Math.floor((player.x - R - world.X0) / 25); gx <= Math.floor((player.x + R - world.X0) / 25); gx++) {
      const l = world.bgrid.get(gz * 8192 + gx); if (!l) continue;
      for (const b of l) { if (seenB.has(b)) continue; seenB.add(b); const p = b.p; mctx.beginPath(); mctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) mctx.lineTo(p[i], p[i + 1]); mctx.closePath(); mctx.fill(); }
    }
  // yollar
  mctx.lineCap = 'round'; mctx.lineJoin = 'round';
  const seenR = new Set(), rl = [];
  for (let gz = Math.floor((player.z - R - world.Z0) / 50); gz <= Math.floor((player.z + R - world.Z0) / 50); gz++)
    for (let gx = Math.floor((player.x - R - world.X0) / 50); gx <= Math.floor((player.x + R - world.X0) / 50); gx++) {
      const l = world.rgrid.get(gz * 4096 + gx); if (!l) continue;
      for (let k = 0; k < l.length; k += 2) if (!seenR.has(l[k])) { seenR.add(l[k]); rl.push(l[k]); }
    }
  rl.sort((a, b) => a.w - b.w);
  for (const r of rl) {
    mctx.beginPath(); mctx.moveTo(r.p[0], r.p[1]); for (let i = 2; i < r.p.length; i += 2) mctx.lineTo(r.p[i], r.p[i + 1]);
    mctx.strokeStyle = RCOL[r.t] || '#ccc'; mctx.lineWidth = Math.max(r.w * 0.9, 2.2 / S); mctx.stroke();
  }
  // GPS rotası
  if (gps) { mctx.beginPath(); mctx.moveTo(gps[0], gps[1]); for (let i = 2; i < gps.length; i += 2) mctx.lineTo(gps[i], gps[i + 1]); mctx.strokeStyle = '#b84dff'; mctx.lineWidth = 5 / S; mctx.stroke(); }
  // araçlar
  for (const v of traffic.list) if (!v.player) { mctx.fillStyle = v.type === 'taxi' ? '#f3c316' : '#e8e8e8'; mctx.fillRect(v.x - 2.5, v.z - 2.5, 5, 5); }
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  // hedef
  const tgt = mission || waypoint;
  if (tgt) {
    const dx = (tgt.x - player.x) * S, dz = (tgt.z - player.z) * S, c = Math.cos(camYaw), sn = Math.sin(camYaw);
    let rx = dx * c - dz * sn, rz = dx * sn + dz * c; const l = Math.hypot(rx, rz), maxR = W / 2 - 16;
    if (l > maxR) { rx *= maxR / l; rz *= maxR / l; }
    mctx.fillStyle = '#ffd84a'; mctx.strokeStyle = '#000'; mctx.lineWidth = 3;
    mctx.beginPath(); mctx.arc(W / 2 + rx, W / 2 + rz, 12, 0, 7); mctx.fill(); mctx.stroke();
  }
  // oyuncu
  const h = (player.vehicle ? player.vehicle.heading : player.heading) - camYaw;
  mctx.save(); mctx.translate(W / 2, W / 2); mctx.rotate(-h);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(0, -18); mctx.lineTo(12, 14); mctx.lineTo(0, 7); mctx.lineTo(-12, 14); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  // kuzey
  const nx = W / 2 + Math.sin(-camYaw) * -(W / 2 - 22) * -1, ny = W / 2 - Math.cos(camYaw) * (W / 2 - 22);
  mctx.fillStyle = 'rgba(0,0,0,.6)'; mctx.beginPath(); mctx.arc(W / 2 - Math.sin(camYaw) * (W / 2 - 22), ny, 15, 0, 7); mctx.fill();
  mctx.fillStyle = '#fff'; mctx.font = 'bold 20px system-ui'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('K', W / 2 - Math.sin(camYaw) * (W / 2 - 22), ny + 1);
}

// ---------------------------------------------------------------- büyük harita
let MAPC = null;
const bmw = $('bigmapwrap'), big = $('bigmap');
const bm = { s: 0, cx: 0, cz: 0, drag: null };
function buildBigMap() {
  const H = IS_TOUCH ? 2048 : 3200, W = Math.round(H * (world.X1 - world.X0) / (world.Z1 - world.Z0));
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), s = W / (world.X1 - world.X0);
  g.fillStyle = '#2b2f2a'; g.fillRect(0, 0, W, H);
  g.setTransform(s, 0, 0, s, -world.X0 * s, -world.Z0 * s);
  const col = { res: '#3d3f3c', park: '#3f5a32', grass: '#46603a', wood: '#33502c', water: '#2f5a7a', cem: '#3f5536', farm: '#4a4a36', field: '#48503a', ind: '#44424a', com: '#4a4040', school: '#4a463c', orchard: '#3e5030' };
  for (const a of world.areas) { const cc = col[a.k]; if (!cc) continue; g.beginPath(); g.moveTo(a.p[0], a.p[1]); for (let i = 2; i < a.p.length; i += 2) g.lineTo(a.p[i], a.p[i + 1]); g.closePath(); g.fillStyle = cc; g.fill(); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  const rs = [...world.roads].filter((r) => r.drive || r.t === 'pedestrian').sort((a, b) => a.w - b.w);
  for (const r of rs) { g.beginPath(); g.moveTo(r.p[0], r.p[1]); for (let i = 2; i < r.p.length; i += 2) g.lineTo(r.p[i], r.p[i + 1]); g.strokeStyle = RCOL[r.t] || '#aaa'; g.lineWidth = Math.max(r.w, 2.4 / s); g.stroke(); }
  // ilçe sınırı
  const bp = world.boundary; g.beginPath(); g.moveTo(bp[0], bp[1]); for (let i = 2; i < bp.length; i += 2) g.lineTo(bp[i], bp[i + 1]); g.closePath();
  g.setLineDash([24, 14]); g.strokeStyle = '#ff6a4a'; g.lineWidth = 3 / s; g.stroke(); g.setLineDash([]);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const boxes = [], k = H / 3200;
  const label = (text, x, z, font, col, stroke) => {
    g.font = font; const w = g.measureText(text).width + 8, h = 30 * k * 1.6;
    const bx = [x - w / 2, z - h / 2, x + w / 2, z + h / 2];
    if (boxes.some((b) => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1])) return;
    boxes.push(bx);
    if (stroke) { g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 4 * k; g.strokeText(text, x, z); }
    g.fillStyle = col; g.fillText(text, x, z);
  };
  // AVM'ler önce (FTZ en önde), sonra mahalleler
  const malls = world.pois.filter((p) => p.k === 'mall' && p.n).sort((a, b) => (/ftz/i.test(b.n) ? 1 : 0) - (/ftz/i.test(a.n) ? 1 : 0));
  for (const p of malls) label(/ftz/i.test(p.n) ? 'FTZ AVM' : p.n.replace(/Alışveriş Merkezi/i, 'AVM'), (p.x - world.X0) * s, (p.z - world.Z0) * s - 12 * k, `800 ${Math.round(20 * k * 1.6)}px system-ui`, '#ffd84a', true);
  for (const p of world.meta.places) label(p.n, (p.x - world.X0) * s, (p.z - world.Z0) * s, `600 ${Math.round(21 * k * 1.6)}px system-ui`, 'rgba(255,255,255,.85)', true);
  for (const p of world.pois) if (p.n && BRAND[p.n] && BRAND[p.n].sub) { const x = (p.x - world.X0) * s, z = (p.z - world.Z0) * s; g.fillStyle = BRAND[p.n].bg; g.fillRect(x - 4 * k, z - 4 * k, 8 * k, 8 * k); }
  MAPC = c; MAPC.s = s;
}
function toggleMap() {
  bmw.hidden = !bmw.hidden;
  if (bmw.hidden) return;
  document.exitPointerLock?.();
  if (!MAPC) buildBigMap();
  bm.cx = player.x; bm.cz = player.z; if (!bm.s) bm.s = Math.min(big.clientWidth, big.clientHeight) / 4000;
  drawBig();
}
function drawBig() {
  big.width = big.clientWidth * devicePixelRatio; big.height = big.clientHeight * devicePixelRatio;
  const g = big.getContext('2d'), d = devicePixelRatio, s = bm.s * d;
  g.fillStyle = '#1e211d'; g.fillRect(0, 0, big.width, big.height);
  g.setTransform(s, 0, 0, s, big.width / 2 - bm.cx * s, big.height / 2 - bm.cz * s);
  g.imageSmoothingQuality = 'high';
  g.drawImage(MAPC, world.X0, world.Z0, MAPC.width / MAPC.s, MAPC.height / MAPC.s);
  if (gps) { g.beginPath(); g.moveTo(gps[0], gps[1]); for (let i = 2; i < gps.length; i += 2) g.lineTo(gps[i], gps[i + 1]); g.strokeStyle = '#c070ff'; g.lineWidth = 5 / s * d; g.stroke(); }
  const tgt = mission || waypoint;
  if (tgt) { g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(tgt.x, tgt.z, 9 / s * d, 0, 7); g.fill(); }
  g.fillStyle = '#ff3b3b'; g.strokeStyle = '#fff'; g.lineWidth = 3 / s * d; g.beginPath(); g.arc(player.x, player.z, 9 / s * d, 0, 7); g.fill(); g.stroke();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(12 * d, 12 * d, 150 * d, 36 * d); g.fillStyle = '#fff'; g.font = `800 ${20 * d}px system-ui`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('KEÇİÖREN', 22 * d, 30 * d);
}
const bmPos = (e) => { const r = big.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / bm.s + bm.cx, (e.clientY - r.top - r.height / 2) / bm.s + bm.cz]; };
const ptrs = new Map(); let pinch = null;
big.addEventListener('pointerdown', (e) => {
  ptrs.set(e.pointerId, [e.clientX, e.clientY]); big.setPointerCapture(e.pointerId);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: bm.s }; bm.drag = null; }
  else bm.drag = { x: e.clientX, y: e.clientY, cx: bm.cx, cz: bm.cz, moved: false };
});
big.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; bm.s = clamp(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, 0.01, 2); drawBig(); return; }
  if (!bm.drag) return; const dx = e.clientX - bm.drag.x, dy = e.clientY - bm.drag.y; if (Math.hypot(dx, dy) > 6) bm.drag.moved = true; bm.cx = bm.drag.cx - dx / bm.s; bm.cz = bm.drag.cz - dy / bm.s; drawBig();
});
const ptrUp = (e) => {
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size === 0) pinch = null; bm.drag = null; return; }
  if (bm.drag && !bm.drag.moved && e.type === 'pointerup') {
    const [x, z] = bmPos(e); waypoint = { x, z };
    if (!mission) { setTarget(x, z); toast('GPS hedefi ayarlandı', 1.2); }
    drawBig();
  }
  bm.drag = null;
};
big.addEventListener('pointerup', ptrUp); big.addEventListener('pointercancel', ptrUp);
big.style.touchAction = 'none';
big.addEventListener('wheel', (e) => { e.preventDefault(); bm.s = clamp(bm.s * (e.deltaY > 0 ? 0.85 : 1.18), 0.01, 2); drawBig(); }, { passive: false });
$('bmclose').onclick = () => toggleMap();

// ---------------------------------------------------------------- güncelleme
function updateFoot(dt) {
  const [f, s] = axes();
  const run = keys.ShiftLeft || keys.ShiftRight || input.run;
  const sp = run ? 6.8 : 2.9;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx;
  let mx = fx * f + rx * s, mz = fz * f + rz * s; const l = Math.hypot(mx, mz);
  let v = 0;
  if (l > 0.08) {
    mx /= Math.max(1, l); mz /= Math.max(1, l);
    const nx = player.x + mx * sp * dt, nz = player.z + mz * sp * dt;
    const slope = (world.ground(nx, nz, player.y + 1) - player.y) / Math.max(0.001, sp * dt * Math.hypot(mx, mz));
    const k = slope > 0 ? clamp(1 - slope * 0.7, 0.45, 1) : 1;
    player.x += mx * sp * dt * k; player.z += mz * sp * dt * k;
    player.heading += angDiff(player.heading, Math.atan2(-mx, -mz)) * Math.min(1, dt * 10);
    v = sp * k * Math.min(1, l);
  }
  collide(player, 0.35);
  // araçlarla itişme
  for (const c of traffic.list) {
    const dx = player.x - c.x, dz = player.z - c.z, d = Math.hypot(dx, dz), m = c.T.W / 2 + 0.4;
    if (d < c.T.L / 2 + 0.4) {
      const [cfx, cfz] = c.fwd(), along = dx * cfx + dz * cfz, side = dx * -cfz + dz * cfx;
      if (Math.abs(along) < c.T.L / 2 + 0.3 && Math.abs(side) < m) {
        if (Math.abs(c.speed) > 4 && !c.player) { player.vy = 4; player.knock = 1.4; toast('Ayy!', 1); }
        const push = m - Math.abs(side); player.x += -cfz * Math.sign(side) * push; player.z += cfx * Math.sign(side) * push;
      }
    }
  }
  const g = world.ground(player.x, player.z, player.y + 1.2);
  if ((keys.Space || input.jump) && player.onGround) { player.vy = 4.8; player.onGround = false; }
  player.vy -= 14 * dt; player.y += player.vy * dt;
  if (player.y <= g) { player.y = g; player.vy = 0; player.onGround = true; }
  player.speed = v;
  animate(player.mesh, dt, player.onGround ? v : 0.2);
  player.mesh.position.set(player.x, player.y, player.z); player.mesh.rotation.y = player.heading;
}
let engineRpm = 0;
function updateCar(dt) {
  const v = player.vehicle, [f, s] = axes();
  traffic.drive(v, dt, { f, s, hand: keys.Space || input.jump || input.brake }, collide);
  if (v.lastHit > 6) { thump(Math.min(0.8, v.lastHit / 20)); toast(v.lastHit > 16 ? 'GÜM!' : 'Tak!', 0.7); v.damage += v.lastHit; }
  // diğer araçlarla çarpışma
  for (const o of traffic.list) {
    if (o === v) continue; const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz), m = (v.T.W + o.T.W) / 2 + Math.min(v.T.L, o.T.L) * 0.25;
    if (d < m && d > 0.01) {
      const nx = dx / d, nz = dz / d, push = m - d, rel = (v.vx - (o.vx || 0)) * nx + (v.vz - (o.vz || 0)) * nz;
      v.x -= nx * push * 0.6; v.z -= nz * push * 0.6; o.x += nx * push * 0.4; o.z += nz * push * 0.4;
      if (rel > 0) { v.vx -= nx * rel * 0.7; v.vz -= nz * rel * 0.7; }
      if (rel > 3) {
        thump(Math.min(0.9, rel / 15)); o.crashT = 5;
        if (o.ai) { o.speed *= 0.3; toast(pick(['“Kör müsün kardeşim!”', '“Sigortan var mı senin?”', '“Ehliyeti nereden aldın?”', '“Allah’ım sen sabır ver”']), 1.6); }
      }
    }
  }
  // yaya çarpması
  const [fx, fz] = v.fwd();
  for (const pd of peds.list) {
    if (pd.knock > 0) continue; const d = Math.hypot(pd.x - v.x, pd.z - v.z);
    if (d < v.T.L / 2 && Math.abs(v.speed) > 3) {
      const along = (pd.x - v.x) * fx + (pd.z - v.z) * fz, side = Math.abs((pd.x - v.x) * -fz + (pd.z - v.z) * fx);
      if (Math.abs(along) < v.T.L / 2 + 0.3 && side < v.T.W / 2 + 0.3) {
        pd.knock = 3.5; pd.vy = 2.5 + Math.abs(v.speed) * 0.12; pd.kx = v.vx * 0.6; pd.kz = v.vz * 0.6; v.vx *= 0.85; v.vz *= 0.85;
        thump(0.3); toast(pick(['“Ayyy!”', '“Bak sen şuna!”', '“Belediyeye şikâyet edeceğim!”', '“Gözün kör mü?”']), 1.4); scareNear(pd.x, pd.z, 20);
      }
    }
  }
  player.x = v.x; player.z = v.z; player.y = v.y;
  $('kmh').textContent = Math.round(Math.abs(v.speed) * 3.6);
  if (eng) {
    const sp = Math.abs(v.speed) * 3.6, gear = Math.min(5, Math.floor(sp / 28)), rpm = 900 + ((sp - gear * 28) / 28) * 4200 + (f > 0 ? 400 : 0);
    engineRpm += (rpm - engineRpm) * Math.min(1, dt * 6);
    const hz = engineRpm / 60 * (v.type === 'bus' ? 0.6 : 1);
    eng.o1.frequency.value = hz; eng.o2.frequency.value = hz * 0.5; eng.f.frequency.value = 300 + engineRpm * 0.25;
    eng.g.gain.value = 0.05 + Math.abs(f) * 0.05;
    skid.gain.value = clamp((v.slip || 0) - 3, 0, 6) * 0.025;
  }
  // gece farlar
  const lightsOn = headlights || sky.night > 0.4;
  headSpot.intensity = lightsOn ? 260 : 0;
  if (lightsOn) { headSpot.position.set(v.x + fx * (v.T.L / 2 + 0.3), v.y + 0.75, v.z + fz * (v.T.L / 2 + 0.3));
    headSpot.target.position.set(v.x + fx * 30, world.ground(v.x + fx * 30, v.z + fz * 30, v.y + 2), v.z + fz * 30); headSpot.target.updateMatrixWorld();
  }
}
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3(), camLook = new THREE.Vector3();
let camInit = false, shake = 0;
function updateCamera(dt) {
  const v = player.vehicle;
  if (v && now - lastLook > 1.5) {
    const moveYaw = Math.hypot(v.vx, v.vz) > 2 && v.speed > 0 ? Math.atan2(-v.vx, -v.vz) : v.heading;
    camYaw += angDiff(camYaw, v.speed < -1 ? v.heading + Math.PI : moveYaw) * Math.min(1, dt * 3);
    camPitch += (0.2 - camPitch) * Math.min(1, dt * 2);
  }
  const ty = player.y + (v ? (v.type === 'bus' ? 3.2 : 1.55) : 1.55);
  camTarget.set(player.x, ty, player.z);
  const d = camDist * (v ? 1 + Math.min(Math.abs(v.speed) / 40, 0.35) : 1);
  let cx = player.x + Math.sin(camYaw) * Math.cos(camPitch) * d, cz = player.z + Math.cos(camYaw) * Math.cos(camPitch) * d;
  let cy = ty + Math.sin(camPitch) * d;
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, x = lerp(player.x, cx, t), z = lerp(player.z, cz, t), y = lerp(ty, cy, t);
    const b = world.insideBuilding(x, z);
    if (b && y < b.top) { const tt = Math.max((i - 1) / 8 - 0.04, 0.12); cx = lerp(player.x, cx, tt); cz = lerp(player.z, cz, tt); cy = lerp(ty, cy, tt); break; }
  }
  cy = Math.max(cy, world.ground(cx, cz, cy) + 0.5);
  camPos.set(cx, cy, cz);
  if (!camInit) { camera.position.copy(camPos); camLook.copy(camTarget); camInit = true; }
  camera.position.lerp(camPos, v ? Math.min(1, dt * 10) : Math.min(1, dt * 18));
  camLook.lerp(camTarget, Math.min(1, dt * 14));
  if (shake > 0) { shake -= dt; camera.position.x += (Math.random() - 0.5) * shake * 0.3; camera.position.y += (Math.random() - 0.5) * shake * 0.3; }
  camera.lookAt(camLook);
  const fov = 60 + (v ? Math.min(Math.abs(v.speed) * 0.45, 16) : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}

// ---------------------------------------------------------------- uyarlanır kalite
// Kare süresini izler. GPU yetişemiyorsa önce çözünürlüğü düşürür, yetmezse ayarları
// kademe kademe kapatır; işlemci yetişemiyorsa doğrudan görüş mesafesini/trafiği azaltır.
const AQ = {
  on: new URLSearchParams(location.search).get('auto') !== '0',
  basePR: Math.min(devicePixelRatio, Q.pr), scale: 1, minScale: IS_TOUCH ? 0.6 : 0.55,
  iv: [], cpu: [], last: 0, t0: 0, lastChange: 0, slowT: 0, fastT: 0, step: 0, shadowSkip: false, frame: 0, notified: false,
};
document.addEventListener('visibilitychange', () => { AQ.iv.length = AQ.cpu.length = 0; });
function setScale(s) {
  AQ.scale = s;
  renderer.setPixelRatio(AQ.basePR * s);
  renderer.setSize(innerWidth, innerHeight);
  if (post) post.composer.setPixelRatio(renderer.getPixelRatio());
}
const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
// sırayla uygulanan düşürme adımları; her biri bir şey yaptıysa true döner
const STEPS = [
  () => { if (!Q.shadows || AQ.shadowSkip) return false; AQ.shadowSkip = true; renderer.shadowMap.autoUpdate = false; return 'gölge güncellemesi yarıya'; },
  () => { if (!post || (post.noBloom && !post.smaa?.enabled)) return false; post.noBloom = true; if (post.smaa) post.smaa.enabled = false; return 'parlama/kenar yumuşatma kapalı'; },
  () => { if (!post?.ao?.enabled) return false; post.ao.enabled = false; return 'ortam gölgesi kapalı'; },
  () => { if (Q.viewR < 700) return false; Q.viewR *= 0.75; Q.detailR = Math.max(120, Q.detailR * 0.75); Q.treeR *= 0.7; Q.fog *= 1.3; Q.cars = Math.ceil(Q.cars * 0.7); Q.peds = Math.ceil(Q.peds * 0.7); Q.parked = Math.ceil(Q.parked * 0.7); return 'görüş mesafesi ve trafik azaltıldı'; },
  () => { if (!sky.sun.castShadow) return false; sky.sun.castShadow = false; renderer.shadowMap.autoUpdate = true; AQ.shadowSkip = false; return 'gölgeler kapalı'; },
  () => { if (Q.viewR < 500) return false; Q.viewR *= 0.75; Q.treeR *= 0.7; Q.fog *= 1.3; Q.cars = Math.ceil(Q.cars * 0.7); Q.peds = Math.ceil(Q.peds * 0.7); return 'görüş mesafesi azaltıldı'; },
];
function degrade() {
  while (AQ.step < STEPS.length) {
    const what = STEPS[AQ.step++]();
    if (what) {
      if (!AQ.notified) { AQ.notified = true; toast('Akıcılık için grafik ayarları\notomatik düşürülüyor', 2.6); }
      console.info('[kalite] ' + what);
      // ilk kez ve kullanıcı açıkça seçmediyse sonraki açılış için bir alt seviye öner
      if (AQ.step >= 4 && !userChoseQ) try { const order = ['low', 'medium', 'high', 'ultra']; localStorage.setItem('geciorenAutoQ', order[Math.max(0, order.indexOf(qName) - 1)]); } catch (e) {}
      return true;
    }
  }
  return false;
}
function adapt(interval, cpuMs) {
  if (!AQ.on || !started || !bmw.hidden || document.hidden) return;
  if (interval > 1500) return; // sekme arka plandaydı
  AQ.iv.push(interval); AQ.cpu.push(cpuMs); if (AQ.iv.length > 45) { AQ.iv.shift(); AQ.cpu.shift(); }
  const t = performance.now();
  if (t - AQ.last < 500 || AQ.iv.length < Math.min(30, 3000 / median(AQ.iv)) || t - AQ.t0 < 4000) return;
  AQ.last = t;
  const iv = median(AQ.iv), cpu = median(AQ.cpu);
  const slow = iv > 1000 / 48, fast = iv < 1000 / 57;
  AQ.slowT = slow ? AQ.slowT + 0.5 : 0; AQ.fastT = fast ? AQ.fastT + 0.5 : 0;
  if (slow && t - AQ.lastChange > 1200) {
    const cpuBound = cpu > iv * 0.75;
    if (!cpuBound && AQ.scale > AQ.minScale + 0.01) { setScale(Math.max(AQ.minScale, AQ.scale * 0.88)); AQ.lastChange = t; }
    else if (AQ.slowT >= 2.5) { degrade(); AQ.lastChange = t; AQ.slowT = 0; AQ.iv.length = AQ.cpu.length = 0; }
  } else if (AQ.fastT >= 3 && AQ.scale < 1 && t - AQ.lastChange > 3000) { setScale(Math.min(1, AQ.scale * 1.06)); AQ.lastChange = t; AQ.fastT = 0; }
}

// ---------------------------------------------------------------- döngü
const clock = new THREE.Timer();
const miniLast = { x: 0, z: 0, yaw: 0 };
let started = false, hudT = 0, miniT = 0, fpsN = 0, fpsT = 0, spawnT = 0, frameMs = 16;
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const fs = performance.now(), interval = lastTs ? ts - lastTs : 16; lastTs = ts;
  clock.update(ts); const dt = Math.min(0.05, clock.getDelta()); now += dt;
  // her bölüm ayrı korunur: birinde hata olursa oyun donmaz, çizim sürer
  if (started) { try { update(dt); } catch (e) { frameError('güncelleme', e); } guardState(); }
  try { stream(player.x, player.z, started ? (frameMs > 25 ? 3 : 6) : 24); } catch (e) { frameError('akış', e); }
  try { render(dt); } catch (e) { frameError('çizim', e); }
  fpsN++; const pn = performance.now(); if (!fpsT) fpsT = pn; if (pn - fpsT > 1000) { frameMs = (pn - fpsT) / fpsN; $('fps').textContent = `${Math.round(fpsN * 1000 / (pn - fpsT))} FPS · ${qName}${AQ.scale < 0.99 ? ' · çözünürlük %' + Math.round(AQ.scale * 100) : ''}${AQ.step ? ' · oto ' + AQ.step : ''}`; fpsN = 0; fpsT = pn; }
  adapt(interval, performance.now() - fs);
}
function update(dt) {
  {
    if (player.vehicle) updateCar(dt); else updateFoot(dt);
    // trafik
    for (let i = traffic.list.length - 1; i >= 0; i--) {
      const v = traffic.list[i];
      const d = Math.hypot(v.x - player.x, v.z - player.z);
      if (v.ai) { traffic.updateAI(v, dt, player); if (v.dead || d > 520) { v.remove(); continue; } }
      else if (!v.player) {
        if (v.parked && d > 240 && v.parked !== 'start') { traffic.parkSlots.delete(v.parked); v.remove(); continue; }
        if (!v.parked && d > 400) { v.remove(); continue; }
        if (Math.abs(v.speed) > 0.05 || v.vx || v.vz) { v.vx = (v.vx || 0) * 0.96; v.vz = (v.vz || 0) * 0.96; v.speed *= 0.96; v.x += v.vx * dt; v.z += v.vz * dt; collide(v); v.place(dt); }
      }
      v.lod(v.player ? 0 : d, sky.night);
    }
    spawnT -= dt;
    if (spawnT <= 0) {
      spawnT = 0.25;
      const moving = traffic.list.filter((v) => v.ai).length, parked = traffic.list.filter((v) => v.parked).length;
      if (moving < Q.cars) traffic.spawnMoving(player.x, player.z);
      if (parked < Q.parked) traffic.spawnParked(player.x, player.z);
      if (peds.list.length < Q.peds) peds.spawn(player.x, player.z);
    }
    peds.update(dt, player.x, player.z);
    // görev
    if (mission) {
      mission.time -= dt;
      const d = Math.hypot(mission.x - player.x, mission.z - player.z);
      if (d < 9) { player.money += mission.reward; toast(`GÖREV TAMAM\n+₺${mission.reward}`, 2.6); beep(660, 0.15); beep(880, 0.3, 'square', 0.1, 0.15); mission = null; beam.visible = ring.visible = false; gps = null; setTimeout(newMission, 3500); }
      else if (mission.time <= 0) { toast('Geç kaldın…\nYeni görev geliyor', 2.4); beep(200, 0.4, 'triangle'); mission = null; gps = null; setTimeout(newMission, 2500); }
    } else if (waypoint && Math.hypot(waypoint.x - player.x, waypoint.z - player.z) < 15) { waypoint = null; gps = null; beam.visible = ring.visible = false; toast('Hedefe vardın', 1.2); }
    gpsT -= dt;
    const tgt = mission || waypoint;
    if (tgt && gpsT <= 0) { gpsT = 2.5; gps = world.route(player.x, player.z, tgt.x, tgt.z); }
    beam.material.opacity = 0.18 + Math.sin(now * 3) * 0.06; ring.rotation.y += dt;
    // saat / hava
    // gündüz 2 sn = 1 oyun dakikası (gün ~26 dk); gece 4 kat hızlı geçer (~5 dk)
    gameMin = (gameMin + dt * timeScale * (0.5 + 1.5 * sky.night)) % 1440;
    if (Math.random() < dt / 240) weatherT = Math.random() < 0.7 ? Math.random() * 0.35 : 0.6 + Math.random() * 0.35;
    weather += (weatherT - weather) * dt * 0.02;
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.3;
      $('money').textContent = '₺' + player.money.toLocaleString('tr-TR');
      $('clock').textContent = clockStr() + (weather > 0.55 ? ' · Bulutlu' : weather > 0.3 ? ' · Parçalı bulutlu' : ' · Açık');
      const r = world.nearestRoad(player.x, player.z, 14, (rr) => !!rr.n);
      let place = null, pd = 1e9; for (const p of world.meta.places) { const d = Math.hypot(p.x - player.x, p.z - player.z) * (p.t === 'village' ? 0.6 : 1); if (d < pd) { pd = d; place = p; } }
      $('street').innerHTML = `${escapeHtml(r ? r.r.n : 'Keçiören')}<small>${escapeHtml(place && pd < 1500 ? place.n : 'Keçiören')} · Rakım ${Math.round(player.y + world.HMIN)} m</small>`;
      let near = false; if (!player.vehicle) for (const v of traffic.list) if (Math.hypot(v.x - player.x, v.z - player.z) < 6.5) near = true;
      const hint = $('hint'); hint.style.display = near ? 'block' : 'none'; hint.textContent = IS_TOUCH ? 'BİN tuşuyla araca bin' : 'F ile araca bin';
      missionUI();
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    // mini harita: hareket ederken 15 Hz, dururken 5 Hz (araç noktaları yine de güncellenir)
    miniT -= dt;
    if (miniT <= 0) {
      const moved = Math.abs(player.x - miniLast.x) + Math.abs(player.z - miniLast.z) > 0.2 || Math.abs(camYaw - miniLast.yaw) > 0.005;
      miniT = moved ? 1 / 15 : 1 / 5; miniLast.x = player.x; miniLast.z = player.z; miniLast.yaw = camYaw; drawMinimap();
    }
    if (amb) amb.gain.value = 0.035 + (1 - sky.night) * 0.03;
  }
}
function render(dt) {
  if (ctxLost) return;
  updateCamera(dt);
  const env = sky.update(gameMin, camera, player, dt, weather);
  buildings.night.value = env.night; props.setNight(env.night); traffic.night = env.night;
  headMat.emissiveIntensity = 0.2 + env.night * 4 + (headlights ? 3 : 0);
  terrain.shared.uWet.value = clamp((weather - 0.6) * 2.5, 0, 0.8);
  if (AQ.shadowSkip) renderer.shadowMap.needsUpdate = (AQ.frame & 1) === 0;
  AQ.frame++;
  if (post) { post.grade.uniforms.uSpeed.value = player.vehicle ? clamp((Math.abs(player.vehicle.speed) - 18) / 25, 0, 1) : 0; post.render(dt, env); }
  else renderer.render(scene, camera);
}

// ---------------------------------------------------------------- dayanıklılık
// aynı hatayı her karede konsola basma; sürekli tekrarlıyorsa oyuncuya söyle
const errSeen = new Map();
function frameError(where, e) {
  const k = where + ': ' + (e && e.message);
  const n = (errSeen.get(k) || 0) + 1; errSeen.set(k, n);
  if (n <= 3) console.error('[hata] ' + k, e);
  if (n === 120) toast('Bir sorun oluştu,\noyun toparlanmaya çalışıyor', 3);
}
// fizik bir şekilde NaN/sonsuz üretirse (oyun "donar") son geçerli konuma dön
const good = { x: 0, y: 0, z: 0, ok: false };
function guardState() {
  const v = player.vehicle;
  const fine = Number.isFinite(player.x + player.y + player.z + camYaw + camPitch) && (!v || Number.isFinite(v.x + v.y + v.z + v.speed + v.heading + (v.vx || 0) + (v.vz || 0)));
  if (fine && player.y > -500) { good.x = player.x; good.y = player.y; good.z = player.z; good.ok = true; return; }
  console.warn('[hata] geçersiz konum, son geçerli konuma dönülüyor');
  if (!Number.isFinite(camYaw + camPitch)) { camYaw = 0; camPitch = 0.22; }
  // bozuk değer bir alandan ötekine yeniden bulaşmasın: tüm sayısal alanları temizle
  for (const o of v ? [player, v] : [player]) for (const k in o) if (typeof o[k] === 'number' && !Number.isFinite(o[k])) o[k] = 0;
  if (!good.ok) { good.x = spawn.x; good.z = spawn.z; good.y = world.ground(good.x, good.z, 3000); }
  if (v) { v.x = good.x; v.z = good.z; v.y = world.ground(good.x, good.z, good.y + 2); v.speed = v.vx = v.vz = 0; if (!Number.isFinite(v.heading)) v.heading = 0; if (v.vy !== undefined) v.vy = 0; v.place?.(0); }
  player.x = good.x; player.z = good.z; player.y = world.ground(good.x, good.z, good.y + 2); if (player.vy !== undefined) player.vy = 0;
}
// grafik bağlamı kaybolursa (sürücü sıfırlanması, bellek baskısı): Three.js geri gelişte yeniden kurar;
// biz gökyüzü ortam haritasını/gölgeleri yenileyip bir kademe düşürürüz. Gelmezse yeniden yükleme düğmesi.
let ctxLost = false, ctxTimer = 0;
canvas.addEventListener('webglcontextlost', () => {
  ctxLost = true; console.warn('[grafik] bağlam kayboldu');
  try { if (!userChoseQ) { const order = ['low', 'medium', 'high', 'ultra']; localStorage.setItem('geciorenAutoQ', order[Math.max(0, order.indexOf(qName) - 1)]); } } catch (e) {}
  const box = $('ctxlost'); box.hidden = false; $('ctxmsg').textContent = 'Grafik sürücüsü sıfırlandı, toparlanıyor…'; $('ctxbtn').hidden = true;
  clearTimeout(ctxTimer); ctxTimer = setTimeout(() => { if (ctxLost) { $('ctxmsg').textContent = 'Grafik toparlanamadı. Oyunu daha düşük ayarla yeniden başlatmak için:'; $('ctxbtn').hidden = false; } }, 6000);
});
canvas.addEventListener('webglcontextrestored', () => {
  ctxLost = false; clearTimeout(ctxTimer); $('ctxlost').hidden = true; console.warn('[grafik] bağlam geri geldi');
  sky.lastEnv = -1e9; renderer.shadowMap.needsUpdate = true;
  if (AQ.on) degrade();
});
$('ctxbtn').addEventListener('click', () => location.reload());
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); post?.setSize(innerWidth, innerHeight); if (!bmw.hidden) drawBig(); });
// başka ekrana taşınınca piksel oranı değişebilir
matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener?.('change', () => { AQ.basePR = Math.min(devicePixelRatio, Q.pr); setScale(AQ.scale); });

progress(1, 'Hazır! Keçiören seni bekliyor.');
camYaw = player.heading;
const sb = $('startbtn'); sb.hidden = false;
// başlangıç ekranındayken sahnedeki malzemeleri arka planda derle (ilk görüşte takılmasın)
(async () => { for (let i = 0; i < 6 && !started; i++) { try { await renderer.compileAsync(scene, camera); } catch (e) {} await new Promise((r) => setTimeout(r, 1500)); } })();
sb.onclick = () => {
  $('loading').remove(); $('hud').hidden = false; started = true; audio(); AQ.t0 = performance.now();
  if (!IS_TOUCH) canvas.requestPointerLock?.()?.catch?.(() => {});
  setTimeout(newMission, 2500);
  toast('GEÇİÖREN\'E HOŞ GELDİN', 2.5);
  if (SOFT_GPU) setTimeout(() => toast('Donanım hızlandırma kapalı:\noyun yavaş çalışabilir', 4), 3200);
};
window.__game = { world, player, traffic, peds, camera, scene, renderer, chunks, terrain, buildings, props, sky, post, THREE, toggleVehicle, setYaw: (y, p) => { camYaw = y; camPitch = p; lastLook = now + 1e6; }, setDist: (d) => { camDist = d; }, setTime: (m) => { gameMin = m; sky.lastEnv = -1e9; }, start: () => sb.onclick(), get started() { return started; }, AQ, setScale, degrade, drawMinimap, jobs: () => jobs.length + (active ? 1 : 0), stream };
requestAnimationFrame(frame);
