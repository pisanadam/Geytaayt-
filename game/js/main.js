// GEÇİÖREN — tüm Keçiören'in gerçek harita ve yükseklik verisiyle kurulduğu özgün açık dünya oyunu.
// Harita: © OpenStreetMap katkıcıları (ODbL) · Yükseklik: SRTM (AWS Terrain Tiles)
import * as THREE from 'three';
import { World, CHUNK, clamp, lerp, angDiff, pip, closestOnSeg } from './world.js';
import { groundTextures, facadeAtlas, roofTextures, shopSignAtlas } from './textures.js';
import { Terrain } from './terrain.js';
import { Buildings } from './buildings.js';
import { Props } from './props.js';
import { SkySystem } from './sky.js';
import { makePost } from './post.js';
import { Traffic, headMat } from './vehicles.js';
import { loadBodies } from './body.js';
import { makePerson, disposePerson, animate, punchPose, handsUp, crouchPose, gunPose, ridePose, skyPose, selfiePose, PCFG } from './people.js';
import { Pedestrians } from './npc.js';
import { L as LINES, GIVERS, PAIN, ASK, DRIVER } from './lines.js';
import { Police } from './police.js';
import { Sound } from './audio.js';
import { Hoods, hoodLabel } from './hoods.js';
import { Missions } from './missions.js';
import { Metro } from './metro.js';
import { drawIcon, iconURL } from './icons.js';
import { FX } from './fx.js';
import { Arsenal, WEAPONS, ORDER as GUNS, weaponIcon } from './weapons.js';
import { Damage } from './carfx.js';
import { chute, skydive } from './fly.js';
import { CAST } from './cast.js';
import { UI } from './ui.js';
import { Radio } from './radio.js';
import { Shops, addPlaces } from './shops.js';
import { Extra } from './extra.js';
import { Phone } from './phone.js';
import { Story } from './story.js';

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
  low: { lq: true, farStep: 120, pr: 1, shadows: false, shadowMap: 1024, shadowRange: 50, post: false, smaa: false, ao: false, terrainN: 32, maskFar: 128, maskNear: 512, viewR: 750, detailR: 130, treeR: 260, treeDensity: 0.35, fog: 0.0017, cars: 14, peds: 48, parked: 10, atlas: 128 },
  medium: { farStep: 90, pr: 1.25, shadows: true, shadowMap: 2048, shadowRange: 85, post: true, smaa: true, ao: false, terrainN: 48, maskFar: 256, maskNear: 512, viewR: 1300, detailR: 300, treeR: 600, treeDensity: 0.75, fog: 0.00095, cars: 26, peds: 64, parked: 22, atlas: 256 },
  high: { farStep: 60, pr: 1.5, shadows: true, shadowMap: 4096, shadowRange: 130, post: true, smaa: true, ao: true, terrainN: 64, maskFar: 256, maskNear: 1024, viewR: 1900, detailR: 420, treeR: 950, treeDensity: 1, fog: 0.0006, cars: 38, peds: 96, parked: 30, atlas: 256 },
  ultra: { farStep: 60, pr: 2, shadows: true, shadowMap: 4096, shadowRange: 160, post: true, smaa: true, ao: true, terrainN: 64, maskFar: 512, maskNear: 1024, viewR: 2600, detailR: 600, treeR: 1300, treeDensity: 1.15, fog: 0.00045, cars: 46, peds: 130, parked: 36, atlas: 256 },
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
let mute0 = false; try { mute0 = localStorage.getItem('geciorenSes') === '0'; } catch (e) {}
const snd = new Sound({ low: !!Q.lq || IS_TOUCH, muted: mute0, lines: [...LINES.chat, ...LINES.tea, ...LINES.queue] });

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
PCFG.blob = !Q.shadows;
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 30000);

// ---------------------------------------------------------------- veri
progress(0.02, 'Harita indiriliyor…');
const [world] = await Promise.all([World.load('data/', progress), loadBodies('data/', !Q.shadows)]);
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
const frus = new THREE.Frustum(), frusM = new THREE.Matrix4(), frusS = new THREE.Sphere();
const peds = new Pedestrians(world, scene, Q, {
  get player() { return player; }, toast: (t, d) => toast(t, d), wallOf: (p) => buildings.wallOf(p), ents: () => metro.ents, hour: () => gameMin / 60, sound: () => (snd.on ? snd : null), vox: () => snd.vox, bubble: (pd, t, d, mad) => bubble(pd, t, d, mad), swear: () => swearOn, hurt: (n, pd) => hurt(n, pd), duty: (p, dt, d) => police.duty(p, dt, d), info: () => talkInfo(),
  visible: (...a) => inView(...a),
});
const inView = (x, y, z, r) => { frusS.center.set(x, y, z); frusS.radius = r; return frus.intersectsSphere(frusS); };
traffic.peds = peds.list;
const police = new Police(world, scene, Q, traffic, peds, {
  get player() { return player; }, collide: (v) => collide(v), visible: inView, snd: () => (snd.on ? snd : null), say: (p, t, d) => peds.speak(p, t, d, 1), sfx: (k, o) => snd.play(k, o),
  changed: (n, old) => { snd.ui('yildiz', 0.8, 1 + n * 0.06); if (!old) toast('POLİS PEŞİNDE!', 1.8); hudT = 0; },
  clear: (esc, n) => { if (esc && n) { stat('kacis'); if (n >= 5) stat('kacis5'); } if (esc) { toast('İzini kaybettirdin', 2); snd.ui('nokta', 0.8); } hudT = 0; },
  bust: () => arrest(), hot: () => guns.hot > 0, fire: (p, o) => guns.npcFire(p, o), popped: (v) => { snd.at('patlak', v.x, v.z, { vol: 1.2, ref: 14 }); shake = 0.5; toast('Lastikler patladı!', 1.6); },
});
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
  'department_store', 'variety_store', 'car_repair', 'beauty', 'florist', 'cosmetics', 'chemist', 'nuts', 'dairy', 'general', 'bag', 'post_office', 'ice_cream', 'car', 'tailor', 'dry_cleaning', 'avci', 'otocu']);
function signStyle(p) {
  if (!p.n || !SIGNKINDS.has(p.k)) return null;
  if (BRAND[p.n]) return BRAND[p.n];
  if (p.k === 'pharmacy') return { bg: '#ffffff', fg: '#d4101e', label: 'E  ' + p.n.replace(/ eczanesi$/i, '').toLocaleUpperCase('tr') + ' ECZANESİ' };
  if (p.k === 'bakery' || p.k === 'pastry') return { bg: '#6d3f1c', fg: '#ffe9b0', label: p.n.toLocaleUpperCase('tr') };
  if (['restaurant', 'fast_food', 'cafe'].includes(p.k)) return { bg: '#8b1a1a', fg: '#fff4d6', label: p.n };
  if (p.k === 'bank') return { bg: '#0d3b66', fg: '#fff', label: p.n };
  if (p.k === 'avci') return { bg: '#24361f', fg: '#f3e3b0', label: p.n.toLocaleUpperCase('tr') };
  if (p.k === 'otocu') return { bg: '#c23b12', fg: '#fff', label: p.n.toLocaleUpperCase('tr') };
  return { bg: '#222', fg: '#ffd84a', label: p.n };
}
{ const f = world.pois.find((p) => /ftz/i.test(p.n || '')); addPlaces(world, [{ x: 4215, z: 8765 }, ...(f ? [f] : [])]); }
buildings.setPois(world.pois, signStyle);
const poiByChunk = new Map();
for (const p of world.pois) { const [cx, cz] = world.chunkOf(p.x, p.z); const k = world.ckey(cx, cz); let a = poiByChunk.get(k); if (!a) poiByChunk.set(k, a = []); a.push(p); }

// ---------------------------------------------------------------- akış (streaming)
const chunks = new Map();
const tileSet = new Set(world.meta.tiles.map(([i, j]) => i + '_' + j));
const tileLoaded = new Set();
const TPC = world.meta.tile / CHUNK;
// karo inmezse (ağ kesintisi) 4 sn sonra yeniden istenir
const tileFail = new Map();
const getTile = (k) => world.loadTile(k).then(() => { tileLoaded.add(k); tileFail.delete(k); }, (e) => { tileFail.set(k, performance.now() + 4000); console.warn('[harita] karo inmedi: ' + k, e && e.message); });
function tileReady(cx, cz) { const k = Math.floor(cx / TPC) + '_' + Math.floor(cz / TPC); return !tileSet.has(k) || tileLoaded.has(k); }
function requestTiles(x, z) {
  for (const k of world.tilesFor(x, z, Q.viewR + 900)) if (!world.tileState.has(k) && !(tileFail.get(k) > performance.now())) getTile(k);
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
const player = { x: 0, z: 0, y: 0, vy: 0, heading: 0, onGround: true, vehicle: null, money: 500, speed: 0, hp: 100, armor: 0, sta: 1, down: 0, held: 0, crouch: false, sky: null, skill: {} };
let started = false, hudT = 0; let swearOn = true; try { swearOn = localStorage.getItem('geciorenKufur') !== '0'; } catch (e) {}
// görünüş (karakter, giysi, saç) değişince gövde yeniden kurulur; yeri ve görünürlüğü korunur
function dress(l) { const o = player.mesh, m = makePerson({ hero: true, ...l }); m.position.copy(o ? o.position : player); m.rotation.copy(o ? o.rotation : m.rotation); m.visible = o ? o.visible : true; scene.add(m); player.mesh = m; player.look = l; if (o) disposePerson(o); hudT = 0; }
player.mesh = makePerson({ hero: true, ...CAST.kadir.look }); player.look = { ...CAST.kadir.look };
scene.add(player.mesh);
// kayıt: para, silahlar, istatistik, hikâye… Her bölüm kendi payını saves'e ekler
let saved = {}, noSave = false; try { saved = JSON.parse(localStorage.getItem('geciorenSave') || '{}') || {}; } catch (e) {}
if (Number.isFinite(saved.money)) player.money = clamp(Math.round(saved.money), 0, 1e8); player.done = saved.done | 0; player.stats = {}; for (const k in saved.stats || {}) if (Number.isFinite(saved.stats[k])) player.stats[k] = saved.stats[k]; for (const k in saved.skill || {}) player.skill[k] = clamp(+saved.skill[k] || 0, 0, 1);
const saves = [(o) => Object.assign(o, { money: player.money, done: player.done || 0, stats: player.stats, skill: player.skill })];
const save = () => { if (noSave) return; const o = {}; for (const f of saves) f(o); try { localStorage.setItem('geciorenSave', JSON.stringify(o)); } catch (e) {} };

const hoods = new Hoods(world, scene);
// başlangıç yerleri: Şenlik Mahallesi (Dutluk metrosu yanı) ya da FTZ AVM önü
const ftz = world.pois.find((p) => /ftz/i.test(p.n || '')) || world.pois.find((p) => p.k === 'mall') || { x: 0, z: 0 };
const STARTS = { senlik: { x: 4215, z: 8765, hood: hoods.find('Şenlik') }, ftz: { x: ftz.x, z: ftz.z } };
let startAt = 'senlik'; try { const s = localStorage.getItem('geciorenStart'); if (STARTS[s]) startAt = s; } catch (e) {}
{ const u = new URLSearchParams(location.search).get('yer'); if (STARTS[u]) startAt = u; }
let spawn = STARTS[startAt];
player.x = spawn.x; player.z = spawn.z;
// verilen noktanın yakınında, aracın sığacağı düzgün bir cadde kenarı bul
function findSpawn(X, Z, hood) {
  const okT = new Set(['secondary', 'tertiary', 'residential', 'unclassified', 'primary']);
  const clear = (x, z, r) => { for (let a = 0; a < 8; a++) if (world.insideBuilding(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return false; return !world.insideBuilding(x, z); };
  const D = (n) => Math.hypot(n.x - X, n.z - Z), cands = world.nodesNear(X, Z, 500).sort((a, b) => D(a) - D(b));
  for (const minW of [7, 5]) for (const n of cands) for (const e of n.e) {
    const r = e.road; if (!okT.has(r.t) || r.w < minW || r.br || r.tu) continue;
    const dx = e.to.x - n.x, dz = e.to.z - n.z, L = Math.hypot(dx, dz); if (L < 30) continue;
    const ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
    const t = 14, off = r.w / 2 - 1.15;
    const cx = n.x + ux * t + rx * off, cz = n.z + uz * t + rz * off;
    const px = n.x + ux * (t - 5) + rx * (r.w / 2 + 1.6), pz = n.z + uz * (t - 5) + rz * (r.w / 2 + 1.6);
    if (hood && hoods.at(px, pz) !== hood) continue;
    if (!clear(cx, cz, 2.6) || !clear(px, pz, 1) || world.nearestRoad(cx, cz, 3, (q) => q !== r && q.drive && q.w > 4)?.d < -1) continue;
    return { car: [cx, cz, Math.atan2(-ux, -uz)], p: [px, pz, Math.atan2(-ux, -uz)] };
  }
  return null;
}

// ---------------------------------------------------------------- ilk yükleme
// (x,z) çevresindeki yakın parçalar bitene kadar kurar; onP(0..1) ilerleme
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function settle(x, z, maxMs, onP) {
  const t0 = performance.now(), lim = Math.min(Q.detailR, 320) + 60; requestTiles(x, z);
  await Promise.race([Promise.all(world.tilesFor(x, z, Q.detailR + 600).map(getTile)), wait(maxMs)]);
  let top = 0, empty = 0;
  while (performance.now() - t0 < maxMs) {
    const left = () => jobs.reduce((n, j) => n + (j.d < lim && !gaveUp(j) ? 1 : 0), 0) + (active && active.j.d < lim ? 1 : 0);
    stream(x, z, 40);
    let n = left();
    // bir aşama bitince sıradaki aşamayı (zemin → bina → donatı) planla
    if (!n) { lastPlan = -1e9; stream(x, z, 5); n = left(); if (!n && ++empty > 1) break; } else empty = 0;
    top = Math.max(top, n); if (onP) onP(1 - n / (top || 1)); await tick();
  }
}
progress(0.64, 'Mahalle inşa ediliyor…');
{ let best = 0; await settle(player.x, player.z, 90000, (p) => { snd.pump(14); best = Math.max(best, p * 0.9); progress(0.64 + 0.34 * best, `Mahalle inşa ediliyor… %${Math.round(best * 100)}`); }); }
// başlangıç noktası ve arabası
let startCar = null;
function placeAt(X, Z, hood) {
  const sp = findSpawn(X, Z, hood) || findSpawn(X, Z);
  if (!sp) { const n = world.nearestNode(X, Z, 800) || world.gnodeArr[0]; player.x = n.x; player.z = n.z; }
  else if (player.vehicle) { const v = player.vehicle; [v.x, v.z, v.heading] = sp.car; v.speed = v.vx = v.vz = 0; v.y = world.ground(v.x, v.z); player.x = v.x; player.z = v.z; player.heading = v.heading; v.place(0); }
  else {
    [player.x, player.z, player.heading] = sp.p;
    if (startCar && startCar.parked === 'start' && traffic.list.includes(startCar)) startCar.remove();
    startCar = traffic.add('sedan', '#7a1018', ...sp.car); startCar.place(0); startCar.parked = 'start';
  }
  player.y = world.ground(player.x, player.z); player.vy = 0;
}
placeAt(spawn.x, spawn.z, spawn.hood);

// ---------------------------------------------------------------- girdi
const keys = {};
const input = { run: false, jump: false, brake: false };
let camYaw = 0, camPitch = 0.22, camDist = 5.5, lastLook = -10, now = 0, timeScale = 1;
let gameMin = 13 * 60, weather = 0.15, weatherT = 0.15, headlights = false;
// hava: c bulut, r yağmur, s kar; geçişler yumuşak
const WX = { acik: { t: 'açık', c: 0.12 }, parcali: { t: 'parçalı bulutlu', c: 0.42 }, bulutlu: { t: 'bulutlu', c: 0.78 }, yagmur: { t: 'yağmurlu', c: 0.86, r: 0.6 }, firtina: { t: 'fırtınalı', c: 1, r: 1, g: 1 }, kar: { t: 'karlı', c: 0.8, s: 1 } }, WXO = ['acik', 'parcali', 'bulutlu', 'yagmur', 'firtina', 'kar'], wx = { k: 'acik', rain: 0, snow: 0, white: 0, wet: 0, T: 200, flash: 0, boltT: 5, now: false };
function setWx(k) { wx.k = k; weatherT = WX[k].c; wx.T = 160 + Math.random() * 240; }
function updateWx(dt) {
  if ((wx.T -= dt) <= 0) { const r = Math.random(); setWx(r < 0.36 ? 'acik' : r < 0.6 ? 'parcali' : r < 0.75 ? 'bulutlu' : r < 0.9 ? 'yagmur' : r < 0.95 ? 'firtina' : 'kar'); } const W = WX[wx.k], k = wx.now ? 0.35 : 0.03; weather += (weatherT - weather) * Math.min(1, dt * k); const ok = weather > W.c - 0.22; if (Math.abs(weather - weatherT) < 0.02) wx.now = false;
  const to = (a, b, sp) => a + clamp(b - a, -dt * sp, dt * sp); wx.rain = to(wx.rain, ok ? W.r || 0 : 0, 0.12); wx.snow = to(wx.snow, ok ? W.s || 0 : 0, 0.12); wx.white = to(wx.white, wx.snow > 0.5 ? 1 : 0, wx.snow > 0.5 ? 0.02 : 0.012); wx.wet = to(wx.wet, wx.rain > 0.1 ? 0.45 + wx.rain * 0.4 : 0, wx.rain > 0.1 ? 0.05 : 0.012);
  if (wx.flash > 0) wx.flash -= dt * 3.4; if (W.g && wx.rain > 0.7 && (wx.boltT -= dt) <= 0) { wx.boltT = 5 + Math.random() * 14; wx.flash = 1; const d = 0.4 + Math.random() * 2.6; if (!metro.mode) snd.play('gok', { vol: 0.95 - d * 0.2, delay: d, rate: 0.9 + Math.random() * 0.2 }); }
  traffic.grip = (1 - 0.22 * wx.wet - 0.38 * wx.white) * (player.ablOn && who === 'kadir' ? 1.7 : 1);
}
addEventListener('keydown', (e) => {
  // arama kutusuna yazarken oyun tuşları çalışmasın
  if (e.target instanceof HTMLInputElement) { if (e.code === 'Escape') toggleMap(); return; }
  if (e.code === 'Tab' || (e.code === 'Space' && started)) e.preventDefault(); if (ui.on) { if (started) ui.keydown(e); return; }
  if (e.repeat) return; keys[e.code] = true;
  if (!started || e.ctrlKey || e.metaKey) return; if (photo && photoKey(e.code)) return;
  if (e.code === 'Tab') return ui.wheel(true); if ((e.code === 'Escape' && bmw.hidden)) return openMenu(); if (story?.key(e.code) || extra?.key(e.code)) return;
  if (e.code === 'KeyF' || e.code === 'Enter') action();
  if (e.code === 'KeyM' || (e.code === 'Escape' && !bmw.hidden)) toggleMap();
  if (e.code === 'KeyX') { if (task) task.cancel?.(); else missions.cancel(); }
  if (e.code === 'Space' && metro.mode === 'train') metro.skip();
  if (e.code === 'KeyH') honk();
  if (e.code === 'KeyE') talk();
  if (e.code === 'KeyP') openPhone(); if (e.code === 'KeyB') ability(); if (e.code === 'KeyR' && player.vehicle) radio?.next();
  if (e.code === 'KeyQ') punch();
  if (e.code === 'KeyN' && !e.ctrlKey && !e.metaKey) toggleSound();
  if (e.code === 'KeyL') { headlights = !headlights; toast(headlights ? 'Farlar açık' : 'Farlar kapalı', 1); }
  if (e.code === 'KeyC' || e.code === 'KeyV') nextCam();
  if (e.code === 'KeyR' && !player.vehicle) guns.reload();
  if (e.code === 'KeyZ' && !player.vehicle) crouchKey();
  if (/^Digit\d$/.test(e.code)) { const n = +e.code[5], id = GUNS[n ? n - 1 : 9]; if (guns.own[id]) guns.equip(id); }
  if (e.code === 'KeyT') { gameMin = (gameMin + 60) % 1440; sky.lastEnv = -1e9; toast('Saat ' + clockStr(), 1); }
  if (e.code === 'KeyY') { const i = (WXO.indexOf(wx.k) + 1) % WXO.length; setWx(WXO[i]); wx.now = true; toast('Hava: ' + WX[wx.k].t, 1.2); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'KeyH') honk(false); if (e.code === 'Tab') ui.wheel(false, true); });
// pencere odağı gidince tuş/joystick basılı kalmasın (karakter kendi kendine yürürdü)
const letGo = () => { for (const k in keys) keys[k] = false; input.jump = input.brake = false; joy.id = look.id = null; joy.x = joy.y = 0; $('joyknob').style.transform = ''; honk(false); guns.press(false); guns.aim = false; };
addEventListener('blur', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) { letGo(); save(); } }); addEventListener('pagehide', () => save());
const canvas = renderer.domElement;
// fare kilitliyken sol tık yumruk atar
canvas.addEventListener('mousedown', (e) => { if (!started || document.pointerLockElement !== canvas) return; if (e.button === 0) guns.press(true); else if (e.button === 2) guns.aim = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) guns.press(false); else if (e.button === 2 && !IS_TOUCH) guns.aim = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('click', () => { if (!IS_TOUCH && started && $('bigmapwrap').hidden) lockPointer(); });
// Esc fareyi bırakır: bizim bırakmadığımız her durumda menü açılır
let ownUnlock = false; const lockPointer = () => { if (!IS_TOUCH && started && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); }, unlockPointer = () => { if (document.pointerLockElement) { ownUnlock = true; document.exitPointerLock(); } };
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { ownUnlock = false; if (ui.on || !ui.w.hidden) unlockPointer(); return; } if (!ownUnlock && started && !ui.on && bmw.hidden && ui.w.hidden && !photo) openMenu(); ownUnlock = false; });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) turnCam(e.movementX * 0.0023, e.movementY * 0.0019);
});
// tekerlek: yayayken birden çok silah varsa silah değiştirir, yoksa kamerayı yaklaştırır
addEventListener('wheel', (e) => { if (!$('bigmapwrap').hidden || !started || ui?.on) return; if (!player.vehicle && !metro.mode && Object.keys(guns.own).length > 1 && !e.altKey) guns.step(Math.sign(e.deltaY)); else camDist = clamp(camDist + Math.sign(e.deltaY) * 0.8, 2.5, 18); }, { passive: true });
let sens = clamp(+saved.bakis || 1, 0.3, 2.5); saves.push((o) => { o.bakis = +sens.toFixed(2); });
function turnCam(dx, dy) { if (player.cut) return; const k = sens * (camera.fov < 45 ? camera.fov / 60 : guns.aiming ? 0.75 : 1); camYaw -= dx * k; camPitch = clamp(camPitch + dy * k, camLow(), 1.25); lastLook = now; }
const camLow = () => (guns.aiming || camMode === 3 || player.sky || player.vehicle?.type === 'heli' ? -1.15 : -0.4);
const joy = { id: null, x: 0, y: 0, cx: 0, cy: 0 }, look = { id: null, x: 0, y: 0 };
if (IS_TOUCH) {
  const J = $('joy'), K = $('joyknob');
  J.addEventListener('touchstart', (e) => { const t = e.changedTouches[0], r = J.getBoundingClientRect(); joy.id = t.identifier; joy.cx = r.left + r.width / 2; joy.cy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) { let dx = t.clientX - joy.cx, dy = t.clientY - joy.cy; const l = Math.hypot(dx, dy); if (l > 56) { dx *= 56 / l; dy *= 56 / l; } joy.x = dx / 56; joy.y = dy / 56; K.style.transform = `translate(${dx}px,${dy}px)`; }
      else if (t.identifier === look.id) { turnCam((t.clientX - look.x) * 0.006, (t.clientY - look.y) * 0.004); look.x = t.clientX; look.y = t.clientY; }
    }
  }, { passive: false });
  const endT = (e) => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; K.style.transform = ''; } if (t.identifier === look.id) look.id = null; } };
  addEventListener('touchend', endT); addEventListener('touchcancel', endT);
  canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (look.id === null) { look.id = t.identifier; look.x = t.clientX; look.y = t.clientY; } e.preventDefault(); }, { passive: false });
  const btn = (id, down, up) => { const b = $(id); b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); down(); }, { passive: false }); for (const ev of ['touchend', 'touchcancel']) b.addEventListener(ev, (e) => { if (e.cancelable) e.preventDefault(); up && up(); }); };
  btn('tbF', () => action()); btn('tbM', () => toggleMap()); btn('tbH', () => honk(), () => honk(false)); btn('tbT', () => talk()); btn('tbP', () => { if (guns.gun && player.vehicle) guns.press(true); else if (guns.gun) guns.press(true); else guns.fire(); }, () => guns.press(false));
  btn('tbJ', () => { if (metro.mode === 'train') metro.skip(); else input.jump = true; }, () => { input.jump = false; });
  btn('tbB', () => { input.brake = true; }, () => { input.brake = false; });
  btn('tbA', () => { guns.aim = !guns.aim; }); btn('tbC', () => crouchKey()); btn('tbPh', () => openPhone()); btn('tbMe', () => openMenu());
  btn('tbR', () => { input.run = !input.run; $('tbR').classList.toggle('on', input.run); });
}
function axes() {
  let f = 0, s = 0; if (player.cut) return [0, 0];
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyA || keys.ArrowLeft) s -= 1; if (keys.KeyD || keys.ArrowRight) s += 1;
  if (joy.id !== null) { f -= joy.y; s += joy.x; }
  return [clamp(f, -1, 1), clamp(s, -1, 1)];
}

// ---------------------------------------------------------------- ses
// üretim sayfa açılırken ayrı iş parçacığında başlar (snd, kalite ayarından hemen sonra kurulur); çalma ilk dokunuşta açılır
const sndUI = () => document.querySelectorAll('.snd').forEach((b) => { b.classList.toggle('off', snd.muted); b.setAttribute('aria-label', snd.muted ? 'Sesi aç' : 'Sesi kapat'); b.title = (snd.muted ? 'Sesi aç' : 'Sesi kapat') + ' (N)'; });
function toggleSound() { snd.setMuted(!snd.muted); try { localStorage.setItem('geciorenSes', snd.muted ? '0' : '1'); } catch (e) {} sndUI(); toast(snd.muted ? 'Ses kapalı' : 'Ses açık', 1); }
document.querySelectorAll('.snd').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); toggleSound(); })); sndUI();
// tarayıcı sesi yalnız kullanıcı hareketinde açar; telefon araması/kilit ekranından sonra da yeniden açılır
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, () => { if (started) snd.unlock(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => snd.hidden(document.hidden));
addEventListener('click', (e) => { if (e.target.closest?.('button')) snd.ui('tik', 0.6); });
let honkT = 0;
function honk(on = true) {
  if (!on || !player.vehicle) return snd.honk(false);
  const v = player.vehicle, [fx, fz] = v.fwd(); if (v.lamps) { v.setSiren(!v.siren); snd.ui('tik', 0.6); return; } snd.honk(true, v.type); if (now - honkT > 0.4) { honkT = now; peds.honk(v.x, v.z, fx, fz); }
}

// ---------------------------------------------------------------- yardımcılar
let toastT = 0;
function toast(s, dur = 2.2) { const t = $('toast'); t.textContent = s; t.style.opacity = 1; toastT = dur; }
const clockStr = () => { const h = Math.floor(gameMin / 60) % 24, m = Math.floor(gameMin % 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
// ---------------------------------------------------------------- konuşma
const nearPed = () => (player.vehicle || metro.mode || busy || player.down || player.held ? null : peds.nearest(player.x, player.z));
function talk() { if (ui.on || busy || player.cut) return; const q = spot(); if (q) { if (q.off) toast(q.off, 1.4); else q.run(); hudT = 0; return; } const pd = nearPed(); if (!pd) return; player.heading = Math.atan2(-(pd.x - player.x), -(pd.z - player.z)); peds.talk(pd); hudT = 0; }
// yol tarifi için bilgiler: "120 metre ileride"
function talkInfo() {
  const rel = (x, z) => { const a = angDiff(camYaw, Math.atan2(-(x - player.x), -(z - player.z))); return Math.abs(a) < 0.7 ? 'ileride' : Math.abs(a) > 2.4 ? 'arka tarafta' : a > 0 ? 'sol tarafta' : 'sağ tarafta'; };
  const g = missions.cur ? null : missions.nearestGiver(), h = hoods.at(player.x, player.z), o = { hood: h ? hoodLabel(h) : '', night: sky.night > 0.5, cloudy: weather > 0.55 }; if (g && g.d < 700) o.giver = { n: g.g.name, d: g.d, dir: rel(g.g.x, g.g.z) };
  let b = null, bd = 1500; for (const e of metro.ents || []) { const d = Math.hypot(e.x - player.x, e.z - player.z); if (d < bd) { bd = d; b = e; } } if (b) o.metro = { n: metro.st[b.k].n, d: bd, dir: rel(b.x, b.z) }; return o;
}
// konuşma balonları: kişinin başının üstünde, en çok dört tane
const bubs = Array.from({ length: 4 }, () => { const e = document.createElement('div'); e.className = 'bub'; e.hidden = true; $('bubs').append(e); return { e, pd: null, t: 0 }; }), bubV = new THREE.Vector3();
function bubble(pd, text, dur, mad) { let b = bubs.find((q) => q.pd === pd) || bubs.find((q) => !q.pd); if (!b) b = bubs.reduce((a, c) => (c.t < a.t ? c : a)); b.pd = pd; b.t = dur; b.e.textContent = text; b.e.classList.toggle('mad', !!mad); b.e.hidden = false; b.w = b.e.offsetWidth; }
function updateBubbles(dt) {
  const W = innerWidth, H = innerHeight; for (const b of bubs) {
    if (!b.pd) continue; b.t -= dt; if (b.t <= 0 || b.pd.gone || metro.mode) { b.pd = null; b.e.hidden = true; continue; }
    const p = b.pd; bubV.set(p.x, p.y + p.look.sy * (/sit|tea/i.test(p.an.name) ? 1.45 : 1.98), p.z); const d = bubV.distanceTo(camera.position); bubV.project(camera); const off = bubV.z > 1 || d > 24 || Math.abs(bubV.x) > 1.05 || Math.abs(bubV.y) > 1.1; b.e.style.visibility = off ? 'hidden' : ''; if (off) continue;
    const x = clamp((bubV.x + 1) / 2 * W, b.w / 2 + 6, W - b.w / 2 - 6), k = clamp(1.12 - d / 40, 0.72, 1); b.e.style.transform = `translate(${x.toFixed(1)}px,${((1 - bubV.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%) scale(${k.toFixed(2)})`; b.e.style.opacity = Math.min(1, b.t * 4);
  }
}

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

// ---------------------------------------------------------------- karartma, ışınlanma, F/BİN
let busy = 0, black = false;
async function fade(fn, text = '') {
  busy++; const f = $('fade'); $('fadetxt').textContent = text; f.classList.add('on'); await wait(280); black = true;
  try { await fn(); } catch (e) { frameError('geçiş', e); }
  black = false; await wait(140); f.classList.remove('on'); busy--;
}
// karartıp (x,z)'ye götürür; place() yer yüklendikten sonra kesin konumu verebilir
function travel(x, z, h, text, place, hold = 0) {
  return fade(async () => {
    const t0 = performance.now(); player.x = x; player.z = z; await settle(x, z, 15000);
    const p = place && place(); if (p) { player.x = p.x; player.z = p.z; h = p.h ?? h; } else if (!place) { player.x = x; player.z = z; }
    if (!player.vehicle) { player.y = world.ground(player.x, player.z); player.vy = 0; player.heading = h; player.mesh.position.set(player.x, player.y, player.z); player.mesh.rotation.y = h; }
    peds.fill(player.x, player.z);
    camYaw = h; camPitch = 0.2; lastLook = now; camInit = false; gpsT = 0; hoodSeen = null;
    if (hold) await wait(hold - (performance.now() - t0));
  }, text);
}
async function goTo(x, z, text, hood) {
  if (busy || player.down || player.held) return; if (metro.mode) return toast('Önce yeryüzüne çık', 1.4);
  if (police.stars) { if (!bmw.hidden) toggleMap(); return toast('Önce polisten kurtul!', 1.6); }
  police.reset();
  if (!bmw.hidden) toggleMap();
  await travel(x, z, player.heading, text, () => { placeAt(x, z, hood); return { x: player.x, z: player.z, h: player.heading }; });
}
function action() {
  if (player.cut) return void story?.key('KeyF'); if (busy || player.down || player.held) return; if (metro.mode) return metro.interact();
  if (!player.vehicle) { const d = metro.door(player.x, player.z); if (d) return void metro.goDown(d.e); }
  toggleVehicle();
}

// ---------------------------------------------------------------- yumruk, can, yakalanma
const punchS = { t: 0, side: 1, hit: false };
function punch() {
  if (!started || busy || metro.mode || player.vehicle || player.down || player.held || player.sky || player.cut || punchS.t > 0 || !player.onGround) return;
  punchS.t = 0.42; punchS.side ^= 1; punchS.hit = false; snd.at('savur', player.x, player.z, { vol: 0.7 });
  // en yakın kişiye (ya da arabaya) dön
  let b = null, bd = 2.3; for (const p of peds.list) { if (p.knock > 0 || p.look.kid) continue; const d = Math.hypot(p.x - player.x, p.z - player.z), a = Math.abs(angDiff(player.heading, Math.atan2(-(p.x - player.x), -(p.z - player.z)))), k = d + a * 0.35; if (d < 2.1 && k < bd + (p.mode === 'fight' ? 0.8 : 0)) { bd = k; b = p; } }
  if (b) player.heading = Math.atan2(-(b.x - player.x), -(b.z - player.z)); punchS.at = b;
}
function punchHit() {
  const fx = -Math.sin(player.heading), fz = -Math.cos(player.heading), p = punchS.at;
  if (p && !p.gone && p.knock <= 0 && Math.hypot(p.x - player.x, p.z - player.z) < 1.75) {
    const bat = guns.W.melee === 2; if (!p.look.kid) p.hp -= (bat ? 1 : 0) + (player.superP ? 9 : rage() ? 2 : 0) + (Math.random() < (player.skill.guc || 0) * 0.6 ? 1 : 0); skill('guc', 0.004); const r = peds.struck(p, fx, fz); if (bat) snd.at('bump', p.x, p.z, { vol: 0.9 }); shake = Math.max(shake, 0.16); if (r === 'cop') police.crime('polisvur', p.x, p.z); else if (r === 'ped' && !p.nocrime) { police.crime('vur', p.x, p.z); if (p.knock > 0) police.crime('devir', p.x, p.z); } if (r === 'cop' && police.stars) { if (p.mode !== 'duty') police.enlist(p, null); police.shoutNow(p, 'hit'); } return;
  }
  // arabaya vurmak: sürücü iner
  for (const v of traffic.list) { const [cx, cz] = v.fwd(), dx = player.x + fx * 0.8 - v.x, dz = player.z + fz * 0.8 - v.z; if (Math.abs(dx * cx + dz * cz) < v.T.L / 2 + 0.1 && Math.abs(-dx * cz + dz * cx) < v.T.W / 2 + 0.1) { snd.crash(v.x, v.z, 4); damage.hurt(v, guns.W.melee === 2 ? 6 : 1.5, true); if (v.unit || v.type === 'police') police.crime('tampon', v.x, v.z); else if (v.ai && !v.out && Math.abs(v.speed) < 3 && Math.random() < 0.7) peds.driverOut(v); else if (v.ai) driverSay(v); return; } }
}
// arabadan inmeden söylenen
function driverSay(v, why = 'crash') { const o = v.vp ??= { look: { sy: 1 }, an: { name: '' }, act: Math.random() < 0.5 ? 'm1' : 'm2', rate: 0.94 + Math.random() * 0.12, voice: { p: 95 + Math.random() * 35, f: 1 }, seed: Math.random(), say: 0 }; o.x = v.x; o.y = v.y - 0.4; o.z = v.z; o.say = 0; peds.swear(o, why, 2.2); }
function hurt(n, by) { if (player.vehicle) return; wound(n); }
// her türlü yara: yelek önce onun payını düşer. Araçtayken can biterse araçtan inip yığılır
function wound(n, why) {
  if (player.down || player.held || busy || metro.mode || player.god || player.cut || !(n > 0)) return; if (rage()) n *= 0.4; if (player.armor > 0 && why) { const a = Math.min(player.armor, n * 0.8); player.armor -= a; n -= a; } player.hp -= n; player.calm = 0; shake = Math.max(shake, Math.min(0.5, 0.12 + n / 60)); snd.at('yumruk', player.x, player.z, { vol: 0.9 });
  const e = $('hurt'); e.style.opacity = clamp(0.35 + n / 60, 0.4, 0.9); clearTimeout(hurt.t); hurt.t = setTimeout(() => { e.style.opacity = player.hp < 30 ? 0.35 : 0; }, 160); hudT = Math.min(hudT, 0.05);
  if (player.hp <= 0) { if (player.vehicle) leaveVehicle(); if (player.sky) endSky(); guns.press(false); guns.aim = false; player.crouch = false; stat('bayilma'); player.hp = 0; player.down = 1; punchS.t = 0; snd.voice(PAIN[0], { act: CAST[G.who].act, voice: CAST[G.who].voice, x: player.x, z: player.z, look: {}, seed: 0.4 }, 1); }
}
// en yakın karakol ya da hastane (haritadaki gerçek yerler)
function nearestPoi(kind, re) { let b = null, bd = 1e9; for (const p of world.pois) { if (p.k !== kind || !p.n || (re && !re.test(p.n)) || !world.inWorld(p.x, p.z)) continue; const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < bd) { bd = d; b = p; } } return b || { x: spawn.x, z: spawn.z, n: '' }; }
async function sendTo(p, title, fee) {
  const pay = Math.min(player.money, fee); if (missions.cur) missions.end(); if (player.vehicle) leaveVehicle(); player.money -= pay; save();
  await travel(p.x, p.z, player.heading, `${title}${p.n ? '\n' + p.n : ''}${pay ? `\n−₺${pay}` : ''}`, () => { police.reset(); peds.fight0(); placeAt(p.x, p.z); return { x: player.x, z: player.z, h: player.heading }; }, 1100);
  if (title === 'YAKALANDIN' && guns.armed) toast('Silahlarına el konuldu', 2.4); if (title === 'YAKALANDIN') guns.drop(); player.hp = 100; player.down = player.held = 0; player.crouch = false; player.mesh.userData.hu = 0; police.reset(); $('hurt').style.opacity = 0; player.mesh.rotation.set(0, player.heading, 0); hudT = 0;
}
function arrest() { stat('yakalanma'); guns.press(false); guns.aim = false; player.crouch = false; if (player.sky) endSky(); if (player.vehicle) leaveVehicle(); player.held = 0.01; player.fee = 100 + police.stars * 100; snd.ui('yakala', 0.9); snd.at('kelepce', player.x, player.z, { vol: 0.9, delay: 0.5 }); toast('YAKALANDIN!', 1.6); input.jump = false; }
// yerde yatma / teslim olma: oyuncu hareket etmez, kısa süre sonra karartılıp götürülür
function updateHeld(dt) {
  const g = world.ground(player.x, player.z, player.y + 1.2); player.y = Math.max(g, player.y - 6 * dt); player.vy = 0; player.speed = 0; player.onGround = true; animate(player.mesh, dt, 0, player.held ? 'walk' : player.down > 0.8 ? 'down' : 'walk'); let tilt = 0;
  vel[0] = vel[1] = 0; if (player.held) { player.held += dt; handsUp(player.mesh); if (player.held > 1.7) { player.held = 0.02; sendTo(nearestPoi('police', /karakol|polis|emniyet/i), 'YAKALANDIN', player.fee); } }
  else { player.down += dt; tilt = -Math.PI / 2 * Math.min(1, (player.down - 1) * 3.2); if (player.down > 3) { player.down = 1.6; sendTo(nearestPoi('hospital', /hastane/i), 'HASTANELİK OLDUN', 200); } }
  player.mesh.position.set(player.x, player.y + (tilt ? 0.12 : 0), player.z); player.mesh.rotation.set(tilt, player.heading, 0, 'YXZ');
}
function leaveVehicle() {
  const v = player.vehicle, [fx, fz] = v.fwd(), air = v.type === 'heli' && v.y - floorAt(v.x, v.z, v.y) > 6; if (v.T.two) v.stand = true; if (camMode === 4) camMode = 1; let ex = v.x + fz * (v.T.W / 2 + 0.8), ez = v.z - fx * (v.T.W / 2 + 0.8);
  if (world.insideBuilding(ex, ez)) { ex = v.x - fz * (v.T.W / 2 + 0.8); ez = v.z + fx * (v.T.W / 2 + 0.8); }
  player.x = ex; player.z = ez; player.y = air ? v.y : floorAt(ex, ez, v.y + 1); player.vy = 0; player.vehicle = null; if (air) { player.heading = v.heading; startSky(v.vx, v.vz); } v.player = false; v.vx = v.vz = 0; v.speed = 0; v.brake = false; v.setSiren(false);
  v.parked = v.parked || 'player'; player.calm = 0; snd.honk(false);
  player.mesh.visible = true; $('speedo').hidden = true; camDist = air ? 8 : 5.5; radio?.stop(); headSpot.intensity = 0; snd.leaveCar();
}

// ---------------------------------------------------------------- araca bin/in
function toggleVehicle() {
  if (player.vehicle) {
    const v = player.vehicle;
    // giderken atlamak: hıza göre can yakar
    const q = Math.abs(v.speed); if (v.type === 'heli' || q <= 5) return leaveVehicle(); const vx = v.vx, vz = v.vz; leaveVehicle(); vel[0] = vx * 0.6; vel[1] = vz * 0.6; v.vx = vx; v.vz = vz; v.speed = q * Math.sign(v.speed || 1); player.vy = 2.4; player.onGround = false; player.roll = 0.6; wound((q - 5) * 2.4); return;
  }
  let best = null, bd = 6.5;
  for (const v of traffic.list) { const d = Math.hypot(v.x - player.x, v.z - player.z); if (d < bd && !v.wreck && !v.lock && Math.abs(v.y - player.y) < 3.5) { bd = d; best = v; } }
  if (!best) return; player.crouch = false; guns.aim = false;
  const cop = best.type === 'police', drv = best.unit && !best.parked && ['chase', 'leave'].includes(police.units.find((u) => u.v === best)?.mode), mine = best.parked === 'start' || best.parked === 'player' || (!best.ai && !best.unit && !best.parked);
  if (best.rider) { const r = best.rider; dismount(best, 'steal'); peds.swear(r, 'steal', 2.2); }
  else if ((best.ai && !best.out) || drv) {
    const [fx, fz] = best.fwd();
    const w = best.T.W / 2 + 0.9, sd = world.insideBuilding(best.x + fz * w, best.z - fx * w) ? -1 : 1;
    const pd = peds.eject(best.x + fz * w * sd, best.z - fx * w * sd, best.x, best.z, DRIVER[best.type], cop ? 'cop' : DRIVER[best.type] ? 'man' : undefined); if (cop) police.enlist(pd, null);
  }
  if (best.out) { const o = best.out; o.home = null; o.say = 0; peds.anger(o, 'steal', 2, 16); }
  best.ai = null; best.out = null; if (cop && !mine) { police.crime('polisaraba', best.x, best.z); best.setSiren(false); } else if (!mine) police.crime(best.parked ? 'park' : 'cal', best.x, best.z);
  if (!mine) stat('calinan'); snd.unlock(); if (best.type !== 'heli') snd.enterCar(best, !best.parked);
  if (best.parked) { traffic.parkSlots.delete(best.parked); best.parked = null; }
  player.vehicle = best; best.player = true; best.vx = -Math.sin(best.heading) * best.speed; best.vz = -Math.cos(best.heading) * best.speed;
  best.stand = false; player.mesh.visible = !!best.T.two; $('speedo').hidden = false; camDist = best.type === 'bus' ? 15 : best.type === 'heli' ? 15 : best.type === 'van' || best.type === 'ambulans' ? 11 : best.T.two ? 5.8 : 8.5; if (best.type === 'heli') toast(IS_TOUCH ? 'YÜKSEL / ALÇAL tuşlarıyla uç' : 'Boşluk: yüksel · Shift: alçal\nWASD: yön', 3); radio?.start(best); extra?.entered(best);
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// far spotu (oyuncu aracı)
// far ışığı sahnede hep var, yalnız şiddeti değişir: görünürlüğü değiştirmek ışık sayısını değiştirip tüm gölgelendiricileri yeniden derletir
const headSpot = new THREE.SpotLight('#fff1d8', 0, 80, 0.5, 0.5, 1.6);
scene.add(headSpot, headSpot.target);

// ---------------------------------------------------------------- görevler + GPS + metro
const missionEl = $('mission');
const DEST = new Set(['supermarket', 'pharmacy', 'bakery', 'mall', 'school', 'hospital', 'place_of_worship', 'restaurant', 'fast_food', 'cafe', 'marketplace', 'townhall', 'post_office', 'bank', 'park', 'police', 'library', 'cinema', 'clinic', 'kindergarten', 'fuel', 'college', 'university']);
const dests = world.pois.filter((p) => p.n && DEST.has(p.k) && world.inWorld(p.x, p.z));
let gps = null, gpsT = 0, waypoint = null, hoodSeen = null;
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const fmtD = (d) => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km';
// (x,z) çevresinin binaları ve zemini indi mi
function ready(x, z) { const [cx, cz] = world.chunkOf(x, z), c = chunks.get(world.ckey(cx, cz)); return !!(c && c.terr) && world.tilesFor(x, z, 60).every((k) => tileLoaded.has(k)); }
const metro = new Metro(world, scene, Q, {
  player, toast, fade, travel, yaw: () => camYaw, look: (h, p) => { camYaw = h; camPitch = p; }, turn: (d) => { camYaw += d; },
  sfx: (k, o) => snd.play(k, { keep: true, ...o }), announce: (t, g) => snd.announce(t, g), train: (...a) => snd.train(...a), onMode: () => { hudT = 0; gpsT = 0; },
  ready,
});
const missions = new Missions(world, scene, {
  player, dests, esc: escapeHtml, toast, sfx: (k, v, r) => snd.ui(k, v, r), metro,
  win: (r, extra) => { player.money += r; player.done = (player.done || 0) + 1; save(); toast(`GÖREV TAMAM\n+₺${r}${extra}`, 2.6); snd.ui('bitti', 1.1); snd.ui('coin', 0.5, 1, 0.9); },
  lose: (t) => { toast(t, 2.4); snd.ui('olmadi'); },
  // görev verenin sesi; arabaya binen yolcunun sesi arabayla gelir
  say: (n, g, ride, t) => { const q = GIVERS[n]; if (q && snd.vox.ready) snd.voice(t || q[1], { act: q[0], get x() { return ride ? player.x : g.x; }, get z() { return ride ? player.z : g.z; } }, 1); },
});
// ---------------------------------------------------------------- ortak oyun nesnesi: silah, hasar, dükkân, hikâye… hepsi bunu kullanır
const slowS = {}; let paused = false, photo = null, task = null, radio = null, extra = null, shops = null, story = null, phone = null, who = 'kadir'; const near = [];
// Rıfat'ın özel yeteneği açıkken az yaralanır, sert vurur
const rage = () => !!player.ablOn && who === 'rifat';
const fx = new FX(world, scene, Q);
const G = {
  w: world, scene, camera, renderer, Q, player, traffic, peds, police, fx, snd, toast, touch: IS_TOUCH, metro, missions, hoods, sky, buildings, terrain, props, keys, input, saves, save, saved, near, LINES,
  free: () => started && !busy && !paused && !metro.mode && !player.down && !player.held && !player.sky && !player.cut, punch, hud: () => ui.hud(), camYaw: () => camYaw, camPitch: () => camPitch, look: (y, q) => { camYaw = y; if (q !== undefined) camPitch = q; lastLook = now; }, now: () => now, real: () => performance.now() / 1000,
  shake: (k) => { shake = Math.max(shake, k); }, kick: (k) => { camPitch = clamp(camPitch - k, -1.15, 1.25); camYaw += (Math.random() - 0.5) * k * 0.7; }, wound, stat, skill, floorAt, collide, axes, travel, goTo, fade, busy: () => busy > 0, toggleVehicle, startSky,
  hitmark: (out, head) => { ui.hitmark(out, head); snd.ui('tik', out ? 0.9 : 0.5, out ? 0.7 : 1.3); if (out) { stat('etkisiz'); if (head) stat('kafa'); skill('nisan', 0.012); } },
  leave: () => { if (player.vehicle) leaveVehicle(); }, dismount, onDown: (p, mine, head) => { extra?.down(p, mine, head); story?.down(p, mine); }, onBoom: (...a) => { story?.boom(...a); },
  hitHeli: (d) => { if (police.hitHeli(d)) { stat('polisheli'); police.crime('heli', player.x, player.z); } },
  slow: (k, v) => { if (v) slowS[k] = v; else delete slowS[k]; }, pause: (on) => { paused = on; if (on) { letGo(); unlockPointer(); } else lockPointer(); snd.duck?.(on); }, canWheel: () => G.free() && bmw.hidden, unlockPointer, relock: () => { if (!ui.on) lockPointer(); }, ability, abl: () => player.abl,
  // para: yetmezse uyarır
  pay(n, why) { if (player.money < n) { toast('Paran yetmiyor', 1.3); snd.ui('olmadi', 0.7); return false; } player.money -= n; stat('harcanan', n); snd.ui('kasa', 0.6); hudT = 0; save(); return true; },
  earn(n, text) { player.money += n; stat('kazanilan', n); snd.ui('coin', 0.7); hudT = 0; if (text !== undefined) toast(`${text}\n+₺${n.toLocaleString('tr-TR')}`, 2.2); save(); },
  minutes: () => gameMin, day: 0, addMinutes: (m) => { gameMin += m; while (gameMin >= 1440) { gameMin -= 1440; G.day++; } sky.lastEnv = -1e9; }, setGps, clearGps: () => { waypoint = null; gps = null; gpsT = 0; }, waypoint: () => waypoint, los: (...a) => police.los(...a), nearestPoi, findSpawn, resetCam: () => { camInit = false; }, setDist: (d) => { camDist = d; }, clockStr, hudNow: () => { hudT = 0; },
  get task() { return task; }, set task(t) { task = t; hudT = 0; gpsT = 0; lastMission = ''; }, get camMode() { return camMode; }, set camMode(m) { camMode = m; }, get selfie() { return selfie; }, set selfie(b) { selfie = b; }, get photo() { return photo; }, set photo(v) { photo = v; },
  get weather() { return wx.k; }, setWeather: (k) => { setWx(k); wx.now = true; }, get swear() { return swearOn; }, set swear(b) { swearOn = b; try { localStorage.setItem('geciorenKufur', b ? '1' : '0'); } catch (e) {} }, get sens() { return sens; }, set sens(v) { sens = v; }, escape: escapeHtml, fmtD,
  WX, WXO, weatherName: () => WX[wx.k].t, ready, dress, toggleMap, get who() { return who; }, set who(k) { who = k; }, get extra() { return extra; }, get shops() { return shops; }, get story() { return story; }, get phone() { return phone; }, get radio() { return radio; },
  hoodName: () => { const h = hoods.at(player.x, player.z); return h ? hoodLabel(h) : 'Keçiören'; }, quality: qName, setQuality: (q) => { try { localStorage.setItem('geciorenQ', q); } catch (e) {} location.hash = ''; location.search = '?q=' + q; },
  // baştan başla: kayıt silinir, sayfa yenilenir (kapanırken yeniden yazılmasın diye kayıt durur)
  wipe: () => { noSave = true; try { localStorage.removeItem('geciorenSave'); } catch (e) {} location.reload(); }, shot: () => { if (post) { post.use(scene); post.render(0.001, envNow); } else renderer.render(scene, camera); },
};
traffic.G = G; const guns = G.guns = new Arsenal(G), damage = G.damage = new Damage(G), ui = G.ui = new UI(G, $('hud')); ui.onVoice = (t, v) => { v.lip = null; return snd.on && snd.vox.ready && snd.vox.cast(v.act, [t]) ? snd.voice(t, v, 1) : 0; }; ui.onHush = (v) => snd.hush(v); guns.load(saved.guns); ui.hud(); player.armor = clamp(saved.armor | 0, 0, 100); player.chute = saved.chute | 0; player.abl = 1; saves.push((o) => { o.guns = guns.save(); o.armor = Math.round(player.armor); o.chute = player.chute | 0; });
radio = new Radio(G); shops = new Shops(G); extra = new Extra(G); phone = new Phone(G); story = new Story(G);
function stat(k, n = 1) { player.stats[k] = (player.stats[k] || 0) + n; extra?.check(k); }
const SKILL = { nefes: 'Nefes', nisan: 'Nişancılık', surus: 'Sürüş', guc: 'Güç', ucus: 'Uçuş' };
function skill(k, n) { const a = player.skill[k] || 0, b = Math.min(1, a + n); player.skill[k] = b; if (Math.floor(b * 10) > Math.floor(a * 10)) toast(`${SKILL[k]} %${Math.floor(b * 10) * 10}`, 1.3); }
// özel yetenek: zaman ağırlaşır (B ya da silah çarkından)
function ability() { if (!G.free()) return; if (player.ablOn) { player.ablOn = false; G.slow('yetenek', 0); return; } if (player.abl < 0.15) return toast('Yetenek dolmadı', 1); if (who === 'kadir' && !player.vehicle) return toast('Kadir’in yeteneği\narabada işe yarar', 1.4); player.ablOn = true; G.slow('yetenek', who === 'rifat' ? 0.75 : 0.32); snd.ui('kusan', 0.6, 0.5); }
// E ile kullanılacak en yakın yer (dükkân, ev, iş…): listedeki her sağlayıcı { t, run, d, off } ya da null döndürür
let spotC = null, spotT = -1; function spot() { if (spotT === now) return spotC; spotT = now; spotC = null; if (busy || metro.mode || player.down || player.held || player.sky) return null; for (const f of near) { const q = f(); if (q && (!spotC || (q.d || 0) < (spotC.d || 0))) spotC = q; } return spotC; }
function openMenu() { if (!started || busy || ui.on || player.cut) return; phone?.menu(); } function openPhone() { if (!started || busy || ui.on || player.cut || player.down || player.held) return; phone?.open(); }
function photoKey(c) { return phone?.photoKey(c); }

missionEl.addEventListener('pointerdown', (e) => { if (e.target.closest('.x')) { e.preventDefault(); if (task) task.cancel?.(); else if (missions.cur) missions.cancel(); else { waypoint = null; gps = null; } hudT = 0; } });
// GPS'in o anki hedefi: görev > haritada seçilen nokta
const goal = () => (task ? task.goal || null : null) || missions.target() || (waypoint && !missions.cur ? { x: waypoint.x, z: waypoint.z, kind: 'gps' } : null);
let lastMission = '';
function missionUI() {
  const i = task ? task.info() : missions.info(), t = goal(); let h = '';
  const d = t ? fmtD(Math.hypot(t.x - player.x, t.z - player.z)) : '', X = '<button class="x" type="button" aria-label="İptal">✕</button>';
  if (i) h = `<img src="${iconURL(i.kind)}" alt=""><div><div class="t">${i.title}</div>${i.warn ? `<b class="w">${i.warn}</b>` : i.text}<div class="r">${[i.time ? `<span class="tm${i.low ? ' low' : ''}">${i.time}</span>` : '', i.extra, d].filter(Boolean).join(' · ')}</div></div>${i.noX ? '' : X}`;
  else if (waypoint) h = `<img src="${iconURL('gps')}" alt=""><div><div class="t">GPS</div>Hedefe ${d}</div>${X}`;
  else if (!metro.mode) { const g = missions.nearestGiver(); if (g && g.d < 450) h = `<img src="${iconURL(g.g.type)}" alt=""><div><div class="t">YAKINDA İŞ VAR</div>${escapeHtml(g.g.name)} · ${fmtD(g.d)}</div>`; }
  if (h !== lastMission) { missionEl.innerHTML = lastMission = h; }
}
// ekrandaki hedef oku: hedef görünmüyorsa kenara yapışır
const mk = $('mk'), mkImg = $('mkimg'), mkTxt = $('mktxt'), mkArr = $('mkarr'), mkV = new THREE.Vector3(); let mkKind = '', mkKey = '', mkY = 0;
function updateMarker() {
  let t = null, small = false;
  if (started && !metro.mode && bmw.hidden && !black) { t = goal(); if (!t && !missions.cur && !task) { const g = missions.nearestGiver(); if (g && g.d > 22 && g.d < 450) { t = { x: g.g.x, z: g.g.z, kind: g.g.type }; small = true; } } }
  if (!t) { if (!mk.hidden) mk.hidden = true; return; }
  const key = (t.x | 0) + ',' + (t.z | 0); if (key !== mkKey) { mkKey = key; mkY = world.ground(t.x, t.z); } if (AQ.frame % 60 === 0) mkY = world.ground(t.x, t.z);
  if (t.kind !== mkKind) { mkKind = t.kind; mkImg.src = iconURL(t.kind); } mk.hidden = false; mk.classList.toggle('sm', small);
  const W = innerWidth, H = innerHeight, d = Math.hypot(t.x - player.x, t.z - player.z);
  mkV.set(t.x, mkY + (small ? 3.6 : 3), t.z).applyMatrix4(camera.matrixWorldInverse); const back = mkV.z > -0.1; if (back) mkV.z = -0.1; mkV.applyMatrix4(camera.projectionMatrix);
  let x = mkV.x, y = mkV.y; if (back) { const l = Math.hypot(x, y) || 1; x = x / l * 3; y = Math.min(y / l * 3, -0.4); }
  const mx = 1 - 88 / W, my = 1 - (IS_TOUCH ? 150 : 120) / H, k = Math.max(Math.abs(x) / mx, Math.abs(y) / my), off = k > 1; if (off) { x /= k; y /= k; }
  const px = (x * 0.5 + 0.5) * W; let py = (-y * 0.5 + 0.5) * H; if (!IS_TOUCH && player.vehicle && px > W - 250 && py > H - 165) py = H - 165; // hız göstergesinin üstüne binmesin
  mk.style.transform = `translate(${px}px,${py}px)`; mkArr.style.display = off ? '' : 'none'; if (off) mkArr.style.transform = `rotate(${Math.atan2(-y * H, x * W)}rad)`;
  const s = fmtD(d); if (mkTxt.textContent !== s) mkTxt.textContent = s;
}

// ---------------------------------------------------------------- mini harita
const mini = $('minimap'), mctx = mini.getContext('2d');
if (IS_TOUCH) mini.width = mini.height = 300; // telefonda küçük tuval: daha az piksel
$('mapwrap').addEventListener('click', () => { if (started && !busy) toggleMap(); });
const poly = (g, p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
const RCOL = { motorway: '#e8a04a', trunk: '#e8b860', primary: '#f0d070', secondary: '#f4f0e0', tertiary: '#e8e4d8', residential: '#cfcac0', unclassified: '#cfcac0', service: '#aaa59c', living_street: '#cfcac0', pedestrian: '#9a9488', footway: '#8a8478', steps: '#8a8478', path: '#8a7a60', track: '#8a7a60', cycleway: '#8a6a60' };
function drawMinimap() {
  const W = mini.width, u = W / (mini.clientWidth || 200), S = W / 2 / (player.vehicle ? 240 : metro.mode ? 420 : 150);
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
  // mahalle sınırları, metro hattı, GPS rotası
  mctx.strokeStyle = 'rgba(255,255,255,.4)'; mctx.lineWidth = 1.2 * u / S; mctx.setLineDash([5 * u / S, 4 * u / S]);
  for (const h of hoods.list) if (h.bb[0] < player.x + R && h.bb[2] > player.x - R && h.bb[1] < player.z + R && h.bb[3] > player.z - R) { poly(mctx, h.p); mctx.closePath(); mctx.stroke(); }
  mctx.setLineDash([]);
  if (metro.ok) { poly(mctx, metro.poly); mctx.strokeStyle = metro.mode ? '#4d9bff' : 'rgba(77,155,255,.55)'; mctx.lineWidth = (metro.mode ? 4 : 2.5) * u / S; mctx.stroke(); }
  if (gps && !metro.mode) { poly(mctx, gps); mctx.strokeStyle = '#b84dff'; mctx.lineWidth = 3 * u / S; mctx.stroke(); }
  // araçlar
  if (!metro.mode) for (const v of traffic.list) if (!v.player) { if (v.type === 'police') continue; mctx.fillStyle = v.type === 'taxi' ? '#f3c316' : '#e8e8e8'; mctx.fillRect(v.x - 2.5, v.z - 2.5, 5, 5); }
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  // simgeler: metro girişleri, görev verenler, toplanacaklar, hedef
  const c = Math.cos(camYaw), sn = Math.sin(camYaw), maxR = W / 2 - 9 * u;
  const put = (x, z, kind, r, clampIt) => {
    const dx = (x - player.x) * S, dz = (z - player.z) * S; let rx = dx * c - dz * sn, rz = dx * sn + dz * c; const l = Math.hypot(rx, rz);
    if (l > maxR) { if (!clampIt) return; rx *= maxR / l; rz *= maxR / l; }
    drawIcon(mctx, kind, W / 2 + rx, W / 2 + rz, r * u);
  };
  if (metro.mode) metro.st.forEach((s) => put(s.cx, s.cz, 'durak', 7));
  else if (metro.ok) for (const e of metro.ents) put(e.x, e.z, 'durak', 6);
  if (!missions.cur && !metro.mode) { const ng = missions.nearestGiver(); for (const g of missions.givers) put(g.x, g.z, g.type, 7.5, ng && ng.g === g); }
  for (const i of missions.items) put(i.x, i.z, 'topla', 5);
  if (!metro.mode) for (const q of [shops, story, extra]) q?.icons(put, player.x, player.z, R);
  const tgt = goal(); if (tgt) put(tgt.x, tgt.z, tgt.kind, 9, true);
  // polis (kovalarken kırmızı-mavi, kenarda da görünür), kavgacılar
  if (!metro.mode) {
    const dot = (x, z, r, col, clampIt) => { const dx = (x - player.x) * S, dz = (z - player.z) * S; let rx = dx * c - dz * sn, rz = dx * sn + dz * c; const l = Math.hypot(rx, rz); if (l > maxR) { if (!clampIt) return; rx *= maxR / l; rz *= maxR / l; } mctx.beginPath(); mctx.arc(W / 2 + rx, W / 2 + rz, r * u, 0, 7); mctx.fillStyle = col; mctx.fill(); mctx.lineWidth = 1.5 * u; mctx.strokeStyle = '#fff'; mctx.stroke(); };
    const fl = Math.floor(now * 2) & 1 ? '#ff2b38' : '#2f6bff'; for (const v of traffic.list) if (v.type === 'police' && !v.player) { const on = v.siren; dot(v.x, v.z, on ? 5.5 : 4, on ? fl : '#5b83d6', on && police.stars); }
    for (const p of peds.list) if (p.mode === 'duty') dot(p.x, p.z, 3.6, fl); else if (p.mode === 'fight' || (p.foe && p.knock <= 0)) dot(p.x, p.z, 3.6, '#ff5a3c', !!p.foe); else if (p.pal) dot(p.x, p.z, 3.6, '#4d9bff', true); if (police.heli?.on) dot(police.heli.x, police.heli.z, 6.5, fl, true);
  }
  // can: haritanın alt kenarında yay
  if (!metro.mode) { const a0 = Math.PI * 0.86, a1 = Math.PI * 0.14, hp = clamp(player.hp / 100, 0, 1), arc = (e, col, w) => { mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2 - 5 * u, a0, a0 + (a1 - a0) * e, true); mctx.strokeStyle = col; mctx.lineWidth = w * u; mctx.stroke(); }; mctx.lineCap = 'round'; arc(1, 'rgba(0,0,0,.72)', 8); if (hp > 0.01) arc(hp, hp < 0.35 ? '#ff4b3e' : '#63d868', 5); if (player.armor > 0.5) { const q0 = Math.PI * 1.14, e = player.armor / 100; mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2 - 5 * u, Math.PI * 1.86 - Math.PI * 0.72 * e, Math.PI * 1.86); mctx.strokeStyle = 'rgba(0,0,0,.72)'; mctx.lineWidth = 8 * u; mctx.stroke(); mctx.strokeStyle = '#58b7ff'; mctx.lineWidth = 5 * u; mctx.stroke(); } }
  // oyuncu
  const h = (player.vehicle ? player.vehicle.heading : player.heading) - camYaw;
  mctx.save(); mctx.translate(W / 2, W / 2); mctx.rotate(-h); mctx.scale(u * 0.5, u * 0.5);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(0, -18); mctx.lineTo(12, 14); mctx.lineTo(0, 7); mctx.lineTo(-12, 14); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  // kuzey
  const kx = W / 2 - Math.sin(camYaw) * (W / 2 - 10 * u), ky = W / 2 - Math.cos(camYaw) * (W / 2 - 10 * u);
  mctx.fillStyle = 'rgba(0,0,0,.6)'; mctx.beginPath(); mctx.arc(kx, ky, 7.5 * u, 0, 7); mctx.fill();
  mctx.fillStyle = '#fff'; mctx.font = `bold ${10 * u}px system-ui`; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('K', kx, ky + 0.5 * u);
}

// ---------------------------------------------------------------- büyük harita
let MAPC = null;
const bmw = $('bigmapwrap'), big = $('bigmap');
const bm = { s: 0, cx: 0, cz: 0, drag: null, sel: null, raf: 0 };
// zemin resmi: alanlar ve yollar bir kez çizilir; yakınlaşınca yollar canlı çizilir, yazılar hep canlıdır
function buildBigMap() {
  const H = IS_TOUCH ? 1536 : 2600, W = Math.round(H * (world.X1 - world.X0) / (world.Z1 - world.Z0));
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), s = W / (world.X1 - world.X0);
  g.fillStyle = '#2b2f2a'; g.fillRect(0, 0, W, H);
  g.setTransform(s, 0, 0, s, -world.X0 * s, -world.Z0 * s);
  const col = { res: '#3d3f3c', park: '#3f5a32', grass: '#46603a', wood: '#33502c', water: '#2f5a7a', cem: '#3f5536', farm: '#4a4a36', field: '#48503a', ind: '#44424a', com: '#4a4040', school: '#4a463c', orchard: '#3e5030' };
  for (const a of world.areas) { const cc = col[a.k]; if (!cc) continue; poly(g, a.p); g.closePath(); g.fillStyle = cc; g.fill(); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  bm.roads = world.roads.filter((r) => r.drive || r.t === 'pedestrian').sort((a, b) => a.w - b.w);
  for (const r of bm.roads) { poly(g, r.p); g.strokeStyle = RCOL[r.t] || '#aaa'; g.lineWidth = Math.max(r.w, 1.5 / s); g.stroke(); }
  MAPC = c; MAPC.s = s;
}
function toggleMap() {
  bmw.hidden = !bmw.hidden;
  if (bmw.hidden) { mapCard(null); $('hoodlist').hidden = true; return; }
  unlockPointer();
  if (!MAPC) buildBigMap();
  bm.cx = player.x; bm.cz = player.z; bm.sel = null; if (!bm.s) bm.s = Math.min(big.clientWidth, big.clientHeight) / 3000;
  drawBig();
}
const redraw = () => { if (!bm.raf) bm.raf = requestAnimationFrame(() => { bm.raf = 0; if (!bmw.hidden) drawBig(); }); };
function drawBig() {
  const d = Math.min(devicePixelRatio, 2), W = big.width = Math.round(big.clientWidth * d), H = big.height = Math.round(big.clientHeight * d);
  const g = big.getContext('2d'), s = bm.s * d, px = 1 / bm.s; // px: ekranda 1 CSS pikselinin metre karşılığı
  bm.cx = clamp(bm.cx, world.X0, world.X1); bm.cz = clamp(bm.cz, world.Z0, world.Z1);
  const x0 = bm.cx - W / 2 / s, x1 = bm.cx + W / 2 / s, z0 = bm.cz - H / 2 / s, z1 = bm.cz + H / 2 / s, vis = (b) => b[0] < x1 && b[2] > x0 && b[1] < z1 && b[3] > z0;
  const toWorld = () => g.setTransform(s, 0, 0, s, W / 2 - bm.cx * s, H / 2 - bm.cz * s), scr = (x, z) => [(x - bm.cx) * bm.s + W / d / 2, (z - bm.cz) * bm.s + H / d / 2];
  g.fillStyle = '#1e211d'; g.fillRect(0, 0, W, H); toWorld(); g.imageSmoothingQuality = 'high';
  g.drawImage(MAPC, world.X0, world.Z0, MAPC.width / MAPC.s, MAPC.height / MAPC.s);
  g.lineCap = g.lineJoin = 'round';
  if (bm.s > MAPC.s * 1.6) for (const r of bm.roads) if (vis(r.bb)) { poly(g, r.p); g.strokeStyle = RCOL[r.t] || '#aaa'; g.lineWidth = Math.max(r.w, 1.2 * px); g.stroke(); }
  // mahalleler
  const cur = hoods.at(player.x, player.z), show = hoods.list.filter((h) => vis(h.bb));
  for (const h of show) { poly(g, h.p); g.closePath(); if (h === bm.sel || h === cur) { g.fillStyle = h === bm.sel ? 'rgba(255,216,74,.2)' : 'rgba(110,190,255,.14)'; g.fill(); } g.setLineDash([7 * px, 5 * px]); g.strokeStyle = h.in ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.22)'; g.lineWidth = 1.3 * px; g.stroke(); }
  g.setLineDash([]); if (bm.sel) { poly(g, bm.sel.p); g.closePath(); g.strokeStyle = '#ffd84a'; g.lineWidth = 3 * px; g.stroke(); }
  poly(g, world.boundary); g.closePath(); g.strokeStyle = '#ff6a4a'; g.lineWidth = 2.5 * px; g.stroke();
  if (metro.ok) { poly(g, metro.poly); g.strokeStyle = '#0d1a30'; g.lineWidth = 7 * px; g.stroke(); g.strokeStyle = '#4d9bff'; g.lineWidth = 4 * px; g.stroke(); }
  if (gps && !metro.mode) { poly(g, gps); g.strokeStyle = '#c070ff'; g.lineWidth = 4.5 * px; g.stroke(); }
  // bundan sonrası ekran koordinatında (yazılar her yakınlıkta aynı boyda)
  g.setTransform(d, 0, 0, d, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; const boxes = [];
  const label = (t, x, y, px, col, w = 700, force) => { g.font = `${w} ${px}px system-ui`; const tw = g.measureText(t).width / 2 + 3, b = [x - tw, y - px * 0.6, x + tw, y + px * 0.6]; if (!force && boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return; boxes.push(b); g.lineWidth = 3.5; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
  if (metro.ok) for (const e of metro.st) { const [x, y] = scr(e.cx, e.cz); drawIcon(g, 'durak', x, y, 9); boxes.push([x - 11, y - 11, x + 11, y + 11]); if (bm.s > 0.07) label(e.n, x, y + 18, 11.5, '#a9d0ff'); }
  for (const h of show.filter((h) => h === bm.sel || h === cur)) { const [x, y] = scr(h.c[0], h.c[1]); label(h.n.toLocaleUpperCase('tr'), x, y, 15, h === bm.sel ? '#ffd84a' : '#bfe2ff', 800); }
  for (const p of world.pois) if (p.k === 'mall' && p.n && (/ftz/i.test(p.n) || bm.s > 0.12)) { const [x, y] = scr(p.x, p.z); label(/ftz/i.test(p.n) ? 'FTZ AVM' : p.n.replace(/Alışveriş Merkezi/i, 'AVM'), x, y, 12.5, '#ffd84a', 800); }
  for (const h of [...show].sort((a, b) => (b.in | 0) - (a.in | 0) || (b.bb[2] - b.bb[0]) - (a.bb[2] - a.bb[0]))) { const [x, y] = scr(h.c[0], h.c[1]); label(h.n, x, y, bm.s > 0.15 ? 14 : 11.5, h.in ? '#fff' : '#b9beb8'); }
  if (bm.s > 0.55) { const seen = new Set(); for (let k = bm.roads.length - 1; k >= 0; k--) { // sokak adları
    const r = bm.roads[k]; if (!r.n || seen.has(r.n) || !vis(r.bb)) continue; let b = 0, bi = 0; for (let i = 0; i < r.p.length - 2; i += 2) { const L = Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]); if (L > b) { b = L; bi = i; } }
    g.font = '600 11px system-ui'; const tw = g.measureText(r.n).width; if (b * bm.s < tw * 0.8) continue; const [x, y] = scr((r.p[bi] + r.p[bi + 2]) / 2, (r.p[bi + 1] + r.p[bi + 3]) / 2); if (x < 0 || y < 0 || x > W / d || y > H / d) continue;
    seen.add(r.n); let a = Math.atan2(r.p[bi + 3] - r.p[bi + 1], r.p[bi + 2] - r.p[bi]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; g.save(); g.translate(x, y); g.rotate(a); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(r.n, 0, 0); g.fillStyle = '#22252a'; g.fillText(r.n, 0, 0); g.restore(); } }
  { const put = (x, z, k, r) => { const [X, Y] = scr(x, z); if (X > -20 && Y > -20 && X < W / d + 20 && Y < H / d + 20) drawIcon(g, k, X, Y, r * 1.35); }; const [mx, mz] = [bm.cx, bm.cz]; if (bm.s > 0.16) shops?.icons(put, mx, mz, Math.hypot(W, H) / d / bm.s / 2); for (const q of [story, extra]) q?.icons(put, mx, mz, 1e5); }
  if (!missions.cur) for (const q of missions.givers) drawIcon(g, q.type, ...scr(q.x, q.z), 10);
  for (const i of missions.items) drawIcon(g, 'topla', ...scr(i.x, i.z), 7);
  const t = goal(); if (t) drawIcon(g, t.kind, ...scr(t.x, t.z), 12); if (bm.pin) { const [x, y] = scr(bm.pin.x, bm.pin.z); drawIcon(g, 'gps', x, y, 9); }
  const [ux, uy] = scr(player.x, player.z), a = player.vehicle ? player.vehicle.heading : metro.mode === 'train' ? camYaw : player.heading;
  g.save(); g.translate(ux, uy); g.rotate(-a); g.fillStyle = '#ff3b3b'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
}
// alttaki kart: mahalle ya da dokunulan nokta
function mapCard(c) {
  const el = $('mapcard'); bm.card = c; if (!c) { el.hidden = true; bm.pin = null; return; }
  $('mct').textContent = c.title; $('mcs').textContent = `${c.sub ? c.sub + ' · ' : ''}${fmtD(Math.hypot(c.x - player.x, c.z - player.z))}`; el.hidden = false;
}
function setGps(x, z) { waypoint = { x, z }; gpsT = 0; if (!metro.mode && !missions.cur) gps = world.route(player.x, player.z, x, z); }
function selectHood(h) {
  bm.sel = h; bm.pin = null; [bm.cx, bm.cz] = h.c; const w = h.bb[2] - h.bb[0], q = h.bb[3] - h.bb[1]; bm.s = clamp(Math.min(big.clientWidth / w, big.clientHeight / q) * 0.62, 0.02, 1.2);
  $('hoodlist').hidden = true; mapCard({ title: hoodLabel(h), sub: h.in ? 'Keçiören' : 'komşu mahalle', x: h.c[0], z: h.c[1], hood: h }); redraw();
}
$('mcgps').onclick = () => { const c = bm.card; if (!c) return; setGps(c.x, c.z); toast(missions.cur ? 'Görev bitince GPS\nburaya yönlendirir' : 'GPS hedefi ayarlandı', 1.6); toggleMap(); };
$('mcgo').onclick = () => { const c = bm.card; if (!c) return; if (metro.mode) { toast('Önce yeryüzüne çık', 1.4); return toggleMap(); } goTo(c.x, c.z, c.title, c.hood); };
$('mcx').onclick = () => { bm.sel = null; mapCard(null); redraw(); };
// mahalle listesi (aranabilir)
const fold = (s) => s.toLocaleLowerCase('tr').replace(/[çğıöşüâî]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i' }[c]));
function fillHoods() {
  const q = fold($('hoodq').value.trim()), L = hoods.list.filter((h) => fold(h.n).includes(q)).sort((a, b) => (b.in | 0) - (a.in | 0) || a.n.localeCompare(b.n, 'tr'));
  $('hoodul').replaceChildren(...(L.length ? L.map((h) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = h.n; if (!h.in) b.className = 'out'; b.onclick = () => selectHood(h); return b; }) : [Object.assign(document.createElement('p'), { textContent: 'Bu adda mahalle yok' })]));
}
$('hoodbtn').onclick = () => { const l = $('hoodlist'); l.hidden = !l.hidden; if (!l.hidden) { $('hoodq').value = ''; fillHoods(); if (!IS_TOUCH) $('hoodq').focus(); } };
$('hoodq').oninput = fillHoods;
const bmPos = (e) => { const r = big.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / bm.s + bm.cx, (e.clientY - r.top - r.height / 2) / bm.s + bm.cz]; };
const zoomAt = (f, e) => { const [ax, az] = bmPos(e); bm.s = clamp(bm.s * f, 0.02, 2.5); const [bx, bz] = bmPos(e); bm.cx += ax - bx; bm.cz += az - bz; redraw(); };
const ptrs = new Map(); let pinch = null;
big.addEventListener('pointerdown', (e) => {
  $('hoodlist').hidden = true; ptrs.set(e.pointerId, [e.clientX, e.clientY]); try { big.setPointerCapture(e.pointerId); } catch (err) {}
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; bm.drag = null; }
  else bm.drag = { x: e.clientX, y: e.clientY, cx: bm.cx, cz: bm.cz, moved: false };
});
big.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; zoomAt(q / pinch.d, { clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }); pinch.d = q; return; }
  if (!bm.drag) return; const dx = e.clientX - bm.drag.x, dy = e.clientY - bm.drag.y; if (Math.hypot(dx, dy) > 7) bm.drag.moved = true; if (bm.drag.moved) { bm.cx = bm.drag.cx - dx / bm.s; bm.cz = bm.drag.cz - dy / bm.s; redraw(); }
});
const ptrUp = (e) => {
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size === 0) pinch = null; bm.drag = null; return; }
  if (bm.drag && !bm.drag.moved && e.type === 'pointerup') {
    let [x, z] = bmPos(e); x = clamp(x, world.X0 + 40, world.X1 - 40); z = clamp(z, world.Z0 + 40, world.Z1 - 40);
    const h = hoods.at(x, z), nr = world.nearestRoad(x, z, 60, (q) => !!q.n); bm.sel = null; bm.pin = { x, z };
    mapCard({ title: nr ? nr.r.n : h ? hoodLabel(h) : 'Seçilen nokta', sub: h ? h.n : '', x, z }); redraw();
  }
  bm.drag = null;
};
big.addEventListener('pointerup', ptrUp); big.addEventListener('pointercancel', ptrUp);
big.style.touchAction = 'none';
big.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 0.85 : 1.18, e); }, { passive: false });
$('bmclose').onclick = () => toggleMap();

// ---------------------------------------------------------------- güncelleme
let walkT = 0; const vel = [0, 0], footEnv = { y: 0, vy: 0, rev: false, g: (x, z) => floorAt(x, z, player.y) };
// yer: üstündeysek çatı da sayılır
function floorAt(x, z, y) { const g = world.ground(x, z, y + 1.2), b = world.insideBuilding(x, z); return b && y > b.top - 0.7 && b.top > g ? b.top : g; }
function updateFoot(dt) {
  if (player.down || player.held) return updateHeld(dt); if (player.sky) return updateSky(dt);
  const [f, s] = axes(), aiming = guns.aiming; if (punchS.t > 0) { punchS.t -= dt; if (!punchS.hit && punchS.t < 0.26) { punchS.hit = true; punchHit(); } }
  // can, dayak yedikten 6 sn sonra dolmaya başlar
  player.calm = (player.calm || 0) + dt; if (player.calm > 6 && player.hp < 100) { player.hp = Math.min(100, player.hp + dt * 9); if (player.hp > 30) $('hurt').style.opacity = 0; } if (player.hitT > 0) player.hitT -= dt;
  const run = keys.ShiftLeft || keys.ShiftRight || input.run;
  // tuşa basınca önce yürür, basılı tutunca hafif koşuya geçer; Shift ile koşar
  // koşmak nefes tüketir; bitince bir süre hafif koşu
  const tired = !player.superR && player.sta <= 0.02 || (player.tired && player.sta < 0.3); player.tired = tired; { const go = run && !aiming && !player.crouch && !tired && Math.hypot(f, s) > 0.5; player.sta = clamp(player.sta + (go ? -dt / (26 + 34 * (player.skill.nefes || 0)) : dt / 9), 0, 1); if (go) skill('nefes', dt / 900); }
  const sp = punchS.t > 0 ? 1.2 : aiming ? (player.crouch ? 1.1 : 1.9) : player.crouch ? (run ? 2.6 : 1.5) : run && !tired ? (player.superR ? 13 : player.boost > 0 ? 8.6 : 6.8) : 1.75 + 1.4 * clamp((walkT - 0.7) / 0.5, 0, 1); if (player.boost > 0) player.boost -= dt;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx;
  let mx = fx * f + rx * s, mz = fz * f + rz * s; const l = Math.hypot(mx, mz);
  let v = 0; walkT = l > 0.6 ? walkT + dt : 0; if (l > 1) { mx /= l; mz /= l; } if (l <= 0.08) mx = mz = 0;
  // hız birden değişmez: kısa bir ivmelenme ve duruş
  { const k = 1 - Math.exp(-dt * (l > 0.08 ? 9 : 13)); vel[0] += (mx * sp - vel[0]) * k; vel[1] += (mz * sp - vel[1]) * k; }
  const vl = Math.hypot(vel[0], vel[1]);
  if (vl > 0.06) {
    const nx = player.x + vel[0] * dt, nz = player.z + vel[1] * dt;
    const slope = (world.ground(nx, nz, player.y + 1) - player.y) / Math.max(0.001, vl * dt);
    const k = slope > 0 ? clamp(1 - slope * 0.7, 0.45, 1) : 1;
    player.x += vel[0] * dt * k; player.z += vel[1] * dt * k;
    if (l > 0.08 && !aiming) player.heading += angDiff(player.heading, Math.atan2(-mx, -mz)) * Math.min(1, dt * 9);
    v = vl * k;
  }
  // nişanda gövde hedefe bakar, bacaklar gidilen yöne döner; geriye giderken adımlar ters işler
  footEnv.rev = false; if (aiming) { let d = l > 0.08 ? angDiff(camYaw, Math.atan2(-mx, -mz)) : clamp(angDiff(camYaw, player.heading), -0.7, 0.7); if (Math.abs(d) > 1.9) { d += d > 0 ? -Math.PI : Math.PI; footEnv.rev = true; } player.heading += angDiff(player.heading, camYaw + clamp(d, -0.9, 0.9)) * Math.min(1, dt * 11); }
  collide(player, 0.35);
  // araçlarla itişme
  for (const c of traffic.list) {
    const dx = player.x - c.x, dz = player.z - c.z, d = Math.hypot(dx, dz), m = c.T.W / 2 + 0.4;
    if (d < c.T.L / 2 + 0.4 && Math.abs(c.y - player.y) < 1.9) {
      const [cfx, cfz] = c.fwd(), along = dx * cfx + dz * cfz, side = dx * -cfz + dz * cfx;
      if (Math.abs(along) < c.T.L / 2 + 0.3 && Math.abs(side) < m) {
        if (Math.abs(c.speed) > 4 && !c.player) { if (!(player.hitT > 0)) { player.hitT = 1.2; snd.at('bump', player.x, player.z, { vol: 0.9 }); hurt(clamp(Math.abs(c.speed) * 2.4, 8, 45), c); if (player.down) return; } player.vy = 3; player.onGround = false; }
        const push = m - Math.abs(side); player.x += -cfz * Math.sign(side) * push; player.z += cfx * Math.sign(side) * push;
      }
    }
  }
  const g = floorAt(player.x, player.z, player.y);
  if ((keys.Space || input.jump) && player.onGround && !player.crouch && !player.cut) { player.vy = player.superJ ? 13 : 4.8; player.onGround = false; snd.at('dur', player.x, player.z, { vol: 0.5 }); }
  player.vy -= 14 * dt; player.y += player.vy * dt;
  if (player.y <= g) { if (!player.onGround && player.vy < -2.5) snd.at('inis', player.x, player.z, { vol: clamp(-player.vy / 9, 0.3, 1) }); if (player.vy < -11.5 && !player.superJ) wound((-player.vy - 10.5) * 8); player.y = g; player.vy = 0; player.onGround = true; }
  else if (player.vy < -8 && player.y - g > 14 && player.chute) return startSky(vel[0], vel[1]);
  player.speed = v; if (player.down) return; player.cr = (player.cr || 0) + clamp((player.crouch ? 1 : 0) - (player.cr || 0), -dt * 4, dt * 4); if (player.roll > 0) player.roll -= dt;
  player.mesh.position.set(player.x, player.y, player.z); player.mesh.rotation.set(0, player.heading, 0); footEnv.y = player.y; footEnv.vy = player.vy; animate(player.mesh, dt, v, player.onGround ? 'walk' : 'air', footEnv); if (punchS.t > 0) { const q = 1 - punchS.t / 0.42; punchPose(player.mesh, Math.sin(Math.PI * clamp((q - 0.12) / 0.75, 0, 1)), guns.W.melee === 2 ? 1 : punchS.side); }
  posePlayer(dt, aiming);
}
// silahlı/eğilmiş duruş: yürüyüş duruşunun üstüne eklenir
function posePlayer(dt, aiming) {
  const m = player.mesh; if (player.cr > 0) crouchPose(m, player.cr); guns.k = clamp(guns.k + (aiming ? dt : -dt) * 6.5, 0, 1); if (selfie) { selfiePose(m); guns.attach(m, false, null); return; }
  if (guns.gun && punchS.t <= 0) { const W = guns.W, r = gunPose(m, { k: guns.k, pitch: -camPitch, tw: angDiff(player.heading, camYaw), hold: W.hold, rec: guns.rec, rel: guns.rel > 0 ? 1 - guns.rel / guns.rel0 : 0 }); guns.attach(m, true, r ? r[0] : null, r ? r[1] + player.heading : 0); }
  else guns.attach(m, guns.armed, null);
}
function crouchKey() { if (busy || metro.mode || player.down || player.held || player.sky || !player.onGround) return; player.crouch = !player.crouch; }
// ---------------------------------------------------------------- hava: serbest düşüş ve paraşüt
const chuteM = chute(); scene.add(chuteM);
function startSky(vx = 0, vz = 0) { player.sky = { t: 0, k: 0, open: false, vx, vz }; player.onGround = false; player.crouch = false; guns.aim = false; camDist = 7; toast(IS_TOUCH ? 'ZIPLA: paraşütü aç' : 'Boşluk: paraşütü aç', 2.4); }
function endSky() { player.sky = null; chuteM.visible = false; player.onGround = true; player.vy = 0; camDist = 5.5; player.y = floorAt(player.x, player.z, player.y + 1); player.mesh.rotation.set(0, player.heading, 0); vel[0] = vel[1] = 0; }
function updateSky(dt) {
  const S = player.sky, [f, s] = axes(); if ((keys.Space || input.jump) && !S.open && S.t > 0.5) { S.open = true; snd.at('parasut', player.x, player.z, { vol: 1 }); } const h = skydive(player, dt, f, s, floorAt); collide(player, 0.4);
  if (h) { const ok = S.k > 0.5; if (ok) stat('parasut'); endSky(); snd.at('inis', player.x, player.z, { vol: 1 }); if (!ok) wound(Math.max(0, h - 8) * 9); return; }
  const k = S.k, tilt = -1.25 * (1 - k); player.mesh.position.set(player.x, player.y + (1 - k) * 0.7, player.z); player.mesh.rotation.set(tilt, player.heading, 0, 'YXZ'); skyPose(player.mesh, S.t, k, s); guns.attach(player.mesh, false, null);
  chuteM.visible = k > 0.02; if (chuteM.visible) { chuteM.position.set(player.x, player.y, player.z); chuteM.rotation.set(0, player.heading, -s * 0.22, 'YXZ'); chuteM.children.forEach((q) => { q.scale.set(0.15 + 0.85 * k, 1, 0.3 + 0.7 * k); q.position.y = 1.55 + 1.3 * k; }); }
  if (now - lastLook > 1) camYaw += angDiff(camYaw, player.heading) * Math.min(1, dt * 2);
}
// ---------------------------------------------------------------- motosiklet sürücüleri (yapay zekâ)
function dismount(v, how) {
  const r = v.rider; v.rider = null; const [fx, fz] = v.fwd(), sp = v.speed; if (how !== 'steal' || v.ai) { v.vx = fx * sp * 0.5; v.vz = fz * sp * 0.5; v.ai = null; } v.stand = true; if (!r || r.gone) return; r.ride = null; r.mode = 'idle'; r.hold = 1; const s = world.insideBuilding(v.x + fz, v.z - fx) ? -1 : 1; r.x = v.x + fz * 0.95 * s; r.z = v.z - fx * 0.95 * s; r.y = world.ground(r.x, r.z, v.y + 1);
  if (how === 'jump') peds.run(r, v.x, v.z, 6, true); else peds.knock(r, how === 'steal' ? 1.6 : 4.5, fz * s * 2 + fx * sp * 0.5, -fx * s * 2 + fz * sp * 0.5, 2, how === 'steal' ? 'steal' : 'hit');
}
function updateRiders() {
  for (const v of traffic.list) { if (v.type !== 'moto' || !v.ai) continue; if (v.rider && v.rider.gone) v.rider = null; if (v.rider || Math.hypot(v.x - player.x, v.z - player.z) > 150) continue;
    const p = peds.person(Math.random() < 0.88 ? 'man' : 'woman', v.x, v.z, v.heading, 'ride'); p.mode = 'ctl'; p.ride = v; v.rider = p; p.ctl = (q, dt, d) => { const b = q.ride; if (!b || b.gone || d > 175) return peds.drop(q); q.x = b.x; q.z = b.z; q.y = b.y; q.h = b.heading; q.h2 = undefined; q.v = 0; }; }
}
function updateCar(dt) {
  const v = player.vehicle, [f, s] = axes(); if (v.wreck) return leaveVehicle(); if (v.type === 'heli') return updateHeli(v, dt, f, s);
  traffic.drive(v, dt, { f, s, hand: keys.Space || input.jump || input.brake }, collide);
  if (v.lastHit > 6) { snd.crash(v.x, v.z, v.lastHit); if (v.lastHit > 10) peds.scare(v.x, v.z, 16); if (v.lastHit > 12) police.crime('kaza', v.x, v.z); v.damage += v.lastHit; damage.crash(v, v.lastHit, v.hitN.nx, v.hitN.nz); if (v.T.two && v.lastHit > 9) return thrown(v, v.lastHit); if (v.lastHit > 13) wound((v.lastHit - 13) * 1.6); }
  // diğer araçlarla çarpışma
  for (const o of traffic.list) {
    if (o === v || Math.abs(o.y - v.y) > 2.4) continue; const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz), m = (v.T.W + o.T.W) / 2 + Math.min(v.T.L, o.T.L) * 0.25;
    if (d < m && d > 0.01) {
      const nx = dx / d, nz = dz / d, push = m - d, rel = (v.vx - (o.vx || 0)) * nx + (v.vz - (o.vz || 0)) * nz;
      v.x -= nx * push * 0.6; v.z -= nz * push * 0.6; o.x += nx * push * 0.4; o.z += nz * push * 0.4;
      if (rel > 0) { v.vx -= nx * rel * 0.7; v.vz -= nz * rel * 0.7; }
      if (rel > 3) {
        snd.crash(v.x + dx / 2, v.z + dz / 2, rel); if (rel > 8) peds.scare(v.x, v.z, 18); o.crashT = 5; const own = v.vx * nx + v.vz * nz; if (o.unit) { o.vx += nx * rel * 0.55; o.vz += nz * rel * 0.55; } shake = Math.max(shake, clamp(rel / 30, 0, 0.5)); damage.crash(v, rel * 0.75, -nx, -nz); damage.crash(o, rel, nx, nz); if (own > 3) o.byMe = true; if (o.rider && rel > 3.5) { dismount(o, 'fall'); police.crime('carp', o.x, o.z); } if (v.T.two && rel > 9) return thrown(v, rel);
        if (o.type === 'police' && !o.parked) { if (own > 2.5) police.crime('tampon', o.x, o.z); } else if (rel > 9) police.crime('kaza', o.x, o.z);
        // sürücü ya iner ya camdan söver
        if (o.ai) { o.speed *= 0.3; if (o.type === 'police') { police.crime('tampon', o.x, o.z); police.alert(); } else if (!o.out && rel > 4.5 && !police.stars && Math.random() < 0.6 && peds.driverOut(o)) { /* indi */ } else if (!o.out) driverSay(o); }
      }
    }
  }
  // yaya çarpması
  const [fx, fz] = v.fwd();
  for (const pd of peds.list) {
    if (pd.knock > 0 || pd.ride || Math.abs(pd.y - v.y) > 2.5) continue; const d = Math.hypot(pd.x - v.x, pd.z - v.z), av = Math.abs(v.speed);
    // önüne araba gelen kenara atlar
    if (av > 6 && d < av * 0.8 + 4 && !(pd.jump > now)) { const sg = Math.sign(v.speed), ah = ((pd.x - v.x) * fx + (pd.z - v.z) * fz) * sg, sd = (pd.x - v.x) * -fz + (pd.z - v.z) * fx; if (ah > 0 && Math.abs(sd) < 1.8) { pd.jump = now + 3; const q = sd < 0 ? 1 : -1; if (pd.mode === 'duty') { pd.x += fz * q * 1.6; pd.z -= fx * q * 1.6; } else if (pd.look.kid || Math.random() < 0.7) { peds.run(pd, pd.x - fz * q, pd.z + fx * q, 0.9); pd.cuss = 1; if (Math.random() < 0.45) peds.swear(pd, 'near', 1.5); } } }
    if (d < v.T.L / 2 && Math.abs(v.speed) > 3 && !pd.safe) {
      const along = (pd.x - v.x) * fx + (pd.z - v.z) * fz, side = Math.abs((pd.x - v.x) * -fz + (pd.z - v.z) * fx);
      if (Math.abs(along) < v.T.L / 2 + 0.3 && side < v.T.W / 2 + 0.3) {
        // çocuklara araba çarpmaz: hep yana sıçrarlar
        if (pd.look.kid) { const q = (pd.x - v.x) * -fz + (pd.z - v.z) * fx < 0 ? 1 : -1, o = v.T.W / 2 + 0.9; pd.x = v.x + fx * along + fz * q * o; pd.z = v.z + fz * along - fx * q * o; peds.run(pd, v.x, v.z, 3, true); if (!(pd.say > 0)) peds.swear(pd, 'near', 1.4); continue; }
        peds.knock(pd, 3.5, v.vx * 0.6, v.vz * 0.6, 2.5 + Math.abs(v.speed) * 0.12); v.vx *= 0.85; v.vz *= 0.85;
        snd.at('bump', pd.x, pd.z, { vol: 1 }); snd.voice(PAIN[1], pd, 1); peds.scare(pd.x, pd.z, 20); police.crime(pd.cop ? 'poliscarp' : 'carp', pd.x, pd.z);
      }
    }
  }
  player.x = v.x; player.z = v.z; player.y = v.y; if (v.T.two) { player.mesh.position.copy(v.mesh.position); player.mesh.quaternion.copy(v.mesh.quaternion); ridePose(player.mesh, v.steer * 1.6); } guns.attach(player.mesh, false, null);
  $('kmh').textContent = Math.round(Math.abs(v.speed) * 3.6);
  snd.drive(dt, v.speed, v.speed < -0.5 ? -f : f, v.slip || 0);
  // gece farlar
  const lightsOn = headlights || sky.night > 0.4;
  headSpot.intensity = lightsOn ? 260 : 0;
  if (lightsOn) { headSpot.position.set(v.x + fx * (v.T.L / 2 + 0.3), v.y + 0.75, v.z + fz * (v.T.L / 2 + 0.3));
    headSpot.target.position.set(v.x + fx * 30, world.ground(v.x + fx * 30, v.z + fz * 30, v.y + 2), v.z + fz * 30); headSpot.target.updateMatrixWorld();
  }
}
// motosikletten savrulma
function thrown(v, hit) { const vx = v.vx, vz = v.vz; leaveVehicle(); vel[0] = vx * 0.7; vel[1] = vz * 0.7; player.vy = 3.4; player.onGround = false; player.y += 0.6; shake = 0.6; wound(8 + (hit - 9) * 3.2); }
function updateHeli(v, dt, f, s) {
  const up = (keys.Space || input.jump ? 1 : 0) - (keys.ShiftLeft || keys.ShiftRight || input.brake ? 1 : 0), h = v.drive(dt, f, s, up, collide); if (h > 0) { damage.hurt(v, h, true); shake = Math.max(shake, 0.4); snd.crash(v.x, v.z, 6 + h / 4); wound(h * 0.25); } if (player.vehicle !== v) return;
  player.x = v.x; player.z = v.z; player.y = v.y; $('kmh').textContent = Math.round(Math.hypot(v.vx, v.vz) * 3.6); snd.rotor(v.rpm, up); headSpot.intensity = 0; guns.attach(player.mesh, false, null);
}
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3(), camLook = new THREE.Vector3();
let camInit = false, shake = 0, camMode = 1, aimK = 0, headHid = false, selfie = false, fpV = null;
const CAMS = ['Yakın kamera', 'Kamera', 'Uzak kamera', 'Birinci şahıs', 'Sinematik kamera'], cine = { x: 0, y: 0, z: 0, t: 0 }, camA = new THREE.Vector3(), camB = new THREE.Vector3();
function nextCam() { const v = player.vehicle; camMode = (camMode + 1) % (v ? 5 : 4); if (v && v.type !== 'heli' && camMode < 3) camDist = [6, 8.5, 13][camMode] * (v.type === 'bus' ? 1.7 : v.T.two ? 0.72 : 1); else if (camMode < 3) camDist = v ? [11, 16, 26][camMode] : [3.4, 5.5, 9][camMode]; cine.t = 0; toast(CAMS[camMode], 0.9); }
// birinci şahısta oyuncunun başı kameranın önünü kapatmasın
function hideHead(on) { if (on === headHid) return; headHid = on; player.mesh.userData.bones.head.scale.setScalar(on ? 0.001 : 1); }
function updateCamera(dt) {
  const v = player.vehicle, aiming = guns.aiming && !v, fp = camMode === 3 && !player.down && !player.sky, scope = aiming && guns.W.scope && guns.aim;
  if (v && now - lastLook > 1.5 && !guns.trig && !ui.on?.side) {
    const moveYaw = Math.hypot(v.vx, v.vz) > 2 && v.speed > 0 && v.type !== 'heli' ? Math.atan2(-v.vx, -v.vz) : v.heading;
    camYaw += angDiff(camYaw, v.speed < -1 && v.type !== 'heli' && !fp ? v.heading + Math.PI : fp ? v.heading : moveYaw) * Math.min(1, dt * (fp ? 6 : 3));
    camPitch += ((v.type === 'heli' ? 0.26 : fp ? 0.12 : 0.2) - camPitch) * Math.min(1, dt * 2);
  } else if (!guns.aiming && !player.sky && v?.type !== 'heli' && !fp && camPitch < -0.4) camPitch += (-0.4 - camPitch) * Math.min(1, dt * 6);
  hideHead((fp || scope) && !v); if (v?.T.two) player.mesh.visible = !fp; dash.visible = fp && !!v && !v.T.two && v.type !== 'heli'; if (fpV && (fpV !== v || !dash.visible)) { for (const w of fpV.wheels) if (w.front) w.piv.visible = true; fpV = null; } if (dash.visible && fpV !== v) { fpV = v; for (const w of v.wheels) if (w.front) w.piv.visible = false; }
  aimK += clamp((aiming ? 1 : 0) - aimK, -dt * 6, dt * 6); if (shake > 0) shake -= dt; const jx = shake > 0 ? (Math.random() - 0.5) * shake * 0.3 : 0, jy = shake > 0 ? (Math.random() - 0.5) * shake * 0.3 : 0;
  if (fp || scope) { // gözden bakış
    const cp = Math.cos(camPitch), dx = -Math.sin(camYaw) * cp, dz = -Math.cos(camYaw) * cp, dy = -Math.sin(camPitch) + (scope ? 0 : 0.06);
    if (v) { const [fx, fz] = v.fwd(), T = v.T, bus = v.type === 'bus', fw = v.type === 'heli' ? 1.9 : T.two ? 0.1 : T.glass[2][0] - (bus ? 0.4 : 0.55), sd = v.type === 'heli' || T.two ? 0 : -T.W * 0.21, h = v.type === 'heli' ? 1.75 : T.two ? 1.62 : T.glass[1][1] - 0.2; camera.position.set(v.x + fx * fw - fz * sd, v.y + h, v.z + fz * fw + fx * sd); const q = Math.sin(v.pitch) * fw; camera.position.y += q; if (dash.visible) { dash.position.copy(camera.position); dash.quaternion.copy(v.mesh.quaternion); dash.wheel.rotation.z = -v.steer * 3.4; } }
    else { const y = player.y + 1.63 - 0.5 * (player.cr || 0) + (player.speed > 0.5 ? Math.sin(player.mesh.userData.phase * Math.PI * 4) * 0.018 : 0); camera.position.set(player.x + dx * 0.16 / Math.max(cp, 0.3), y, player.z + dz * 0.16 / Math.max(cp, 0.3)); }
    camera.position.x += jx; camera.position.y += jy; camLook.set(camera.position.x + dx * 10, camera.position.y + dy * 10, camera.position.z + dz * 10); camera.lookAt(camLook); if (v) camera.rotateZ(v.roll * 0.8 + (v.T.two ? v.bodyRoll * 0.6 : 0)); camInit = false; return setFov(scope ? 13 : 72, dt * 4);
  }
  if (camMode === 4 && v && v.type !== 'heli') { // yol kenarından çekim
    const [fx, fz] = v.fwd(), sp = Math.hypot(v.vx, v.vz); cine.t -= dt; let d = Math.hypot(cine.x - v.x, cine.z - v.z); if (cine.t <= 0 || d > 62 || (cine.t < 5 && !police.los(cine.x, cine.z, v.x, v.z))) { for (let i = 0; i < 14; i++) { const a = 14 + sp * 1.4 + Math.random() * 10, q = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 6), x = v.x + fx * a - fz * q, z = v.z + fz * a + fx * q; if (world.insideBuilding(x, z) || !police.los(x, z, v.x, v.z)) continue; cine.x = x; cine.z = z; cine.y = world.ground(x, z) + 0.6 + Math.random() * 4; break; } cine.t = 6.5; d = Math.hypot(cine.x - v.x, cine.z - v.z); }
    camera.position.set(cine.x + jx, Math.max(cine.y, world.ground(cine.x, cine.z) + 0.5) + jy, cine.z); camLook.set(v.x, v.y + 0.9, v.z); camera.lookAt(camLook); camInit = false; return setFov(clamp(1500 / (d + 12), 20, 62), dt * 3);
  }
  const heli = v?.type === 'heli', ty = player.y + (v ? (v.type === 'bus' ? 3.2 : heli ? 2.2 : 1.55) : player.sky ? 1.9 : 1.55 - 0.45 * (player.cr || 0));
  camTarget.set(player.x, ty, player.z);
  const d = camDist * (v ? 1 + Math.min(Math.abs(v.speed) / (heli ? 90 : 40), 0.35) : 1);
  let cx = player.x + Math.sin(camYaw) * Math.cos(camPitch) * d, cz = player.z + Math.cos(camYaw) * Math.cos(camPitch) * d;
  let cy = ty + Math.sin(camPitch) * d;
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, x = lerp(player.x, cx, t), z = lerp(player.z, cz, t), y = lerp(ty, cy, t);
    const b = world.insideBuilding(x, z);
    if (b && y < b.top) { const tt = Math.max((i - 1) / 8 - 0.04, 0.12); cx = lerp(player.x, cx, tt); cz = lerp(player.z, cz, tt); cy = lerp(ty, cy, tt); break; }
  }
  cy = Math.max(cy, world.ground(cx, cz, cy) + 0.5);
  camPos.set(cx, cy, cz);
  if (aimK > 0) { // omuz üstü nişan: kamera sağ omzun arkasında, bakış tam nişan yönünde
    const k = aimK * aimK * (3 - 2 * aimK), cp = Math.cos(camPitch), sp = Math.sin(camPitch), rx = Math.cos(camYaw), rz = -Math.sin(camYaw), py = player.y + 1.66 - 0.52 * (player.cr || 0); let side = 0.52, dd = 1.95; while (side > 0 && world.insideBuilding(player.x + rx * (side + 0.25), player.z + rz * (side + 0.25))) side -= 0.13; const ax = player.x + rx * side, az = player.z + rz * side;
    for (let i = 1; i <= 6; i++) { const q = 1.95 * i / 6, x = ax + Math.sin(camYaw) * cp * q, z = az + Math.cos(camYaw) * cp * q, y = py + sp * q, b = world.insideBuilding(x, z); if ((b && y < b.top) || y < world.ground(x, z, y + 0.5) + 0.25) { dd = Math.max(0.35, q - 0.4); break; } }
    camA.set(ax + Math.sin(camYaw) * cp * dd, py + sp * dd, az + Math.cos(camYaw) * cp * dd); camB.set(ax - Math.sin(camYaw) * cp * 3, py - sp * 3, az - Math.cos(camYaw) * cp * 3); camPos.lerp(camA, k); camTarget.lerp(camB, k);
  }
  if (!camInit) { camera.position.copy(camPos); camLook.copy(camTarget); camInit = true; }
  camera.position.lerp(camPos, v ? Math.min(1, dt * 10) : Math.min(1, dt * (18 + 40 * aimK)));
  camLook.lerp(camTarget, Math.min(1, dt * (14 + 46 * aimK)));
  camera.position.x += jx; camera.position.y += jy;
  camera.lookAt(camLook);
  setFov(60 + (v ? Math.min(Math.abs(v.speed) * 0.45, 16) : 0) - (guns.aim && guns.aiming ? 12 : 0) + (player.sky && !player.sky.open ? 14 : 0), dt);
}
// yan panel açıkken (giyim, kuaför, tamirhane) karakter ya da araç ekranın boş kalan yarısına kayar
let vSh = 0, vOn = false;
function panelShift(dt) {
  const on = !!ui.on?.side && !photo; if (photo) vSh = 0; vSh += clamp((on ? 1 : 0) - vSh, -dt * 5, dt * 5); if (vSh <= 0) { if (vOn) { camera.clearViewOffset(); vOn = false; } return; }
  const W = innerWidth, H = innerHeight, port = W <= 620 && H > W, k = vSh * vSh * (3 - 2 * vSh); vOn = true; camera.setViewOffset(W, H, port ? 0 : Math.min(360, W * 0.48) / 2 * k, port ? H * 0.24 * k : 0, W, H);
}
function setFov(fov, dt) { if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 7); camera.updateProjectionMatrix(); } }
// birinci şahıs sürüşte ön göğüs ve direksiyon
const dash = (() => {
  const g = new THREE.Group(), dk = new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.8 }), md = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.7 }), add = (geo, m, x, y, z, rx = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.x = rx; g.add(q); return q; };
  add(new THREE.BoxGeometry(1.7, 0.3, 0.5), dk, 0.36, -0.52, -0.82, 0.12); add(new THREE.BoxGeometry(0.42, 0.13, 0.2), md, 0, -0.36, -0.7, 0.2); add(new THREE.BoxGeometry(0.3, 0.2, 0.04), md, 0.4, -0.38, -0.6, -0.15); const w = g.wheel = new THREE.Group(); w.add(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.017, 8, 28), md)); for (const a of [0, 2.2, -2.2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.016), md); b.position.set(Math.sin(a) * 0.09, -Math.cos(a) * 0.09, 0); b.rotation.z = a; w.add(b); } const p = new THREE.Group(); p.position.set(0, -0.36, -0.46); p.rotation.x = -0.45; p.add(w); g.add(p); g.visible = false; scene.add(g); return g;
})();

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
  () => { if (!post?.ao || post.noAO) return false; post.noAO = true; post.ao.enabled = false; return 'ortam gölgesi kapalı'; },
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
  if (busy) { AQ.iv.length = AQ.cpu.length = 0; AQ.slowT = AQ.fastT = 0; return; }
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
let miniT = 0, fpsN = 0, fpsT = 0, spawnT = 0, frameMs = 16;
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const fs = performance.now(), interval = lastTs ? ts - lastTs : 16; lastTs = ts;
  clock.update(ts); const real = Math.min(0.05, clock.getDelta()); let sl = 1; for (const k in slowS) sl = Math.min(sl, slowS[k]); const dt = paused ? 0 : real * sl; now += dt; if (snd.on) snd.slow?.(paused ? 1 : sl);
  // her bölüm ayrı korunur: birinde hata olursa oyun donmaz, çizim sürer
  if (started && !busy && !paused) { try { update(dt); } catch (e) { frameError('güncelleme', e); } guardState(); }
  try { stream(player.x, player.z, started ? (frameMs > 25 ? 3 : 6) : 24); } catch (e) { frameError('akış', e); }
  if (!black) try { render(dt, real); updateMarker(); updateBubbles(dt); if (started) ui.frame(real, G); } catch (e) { frameError('çizim', e); }
  if (started) try { updateSound(dt); } catch (e) { frameError('ses', e); }
  fpsN++; const pn = performance.now(); if (!fpsT) fpsT = pn; if (pn - fpsT > 1000) { frameMs = (pn - fpsT) / fpsN; $('fps').textContent = `${Math.round(fpsN * 1000 / (pn - fpsT))} FPS · ${qName}${AQ.scale < 0.99 ? ' · çözünürlük %' + Math.round(AQ.scale * 100) : ''}${AQ.step ? ' · oto ' + AQ.step : ''}`; fpsN = 0; fpsT = pn; }
  adapt(interval, performance.now() - fs);
}
// GPS çizgisi: yoldan sapılmadıkça yeniden aranmaz, geçilen kısım silinir (uzun rotada her aramada takılmasın)
function updateGps(dt) {
  gpsT -= dt; if (gpsT > 0) return; gpsT = 0.5;
  const t = metro.mode ? null : goal();
  if (!t) { gps = null; gpsKey = ''; return; }
  const key = Math.round(t.x) + ',' + Math.round(t.z);
  if (key === gpsKey && gps) {
    let bd = 1e9, bi = 0; for (let i = 0; i < gps.length - 2; i += 2) { const [qx, qz] = closestOnSeg(player.x, player.z, gps[i], gps[i + 1], gps[i + 2], gps[i + 3]), d = Math.hypot(qx - player.x, qz - player.z); if (d < bd) { bd = d; bi = i; } }
    if (bd < 32) { if (bi > 0) gps = gps.slice(bi); return; }
    if (performance.now() - gpsAt < 2500) return;
  }
  gpsKey = key; gpsAt = performance.now(); gps = world.route(player.x, player.z, t.x, t.z);
}
let gpsKey = '', gpsAt = 0, areaT = 0, hoodT = 0, dockH = '';
function updateTraffic(dt) {
  police.update(dt, sky.night);
  for (let i = traffic.list.length - 1; i >= 0; i--) {
    const v = traffic.list[i]; if (!v) continue;
    const d = Math.hypot(v.x - player.x, v.z - player.z);
    if (v.script) v.script(v, dt); else if (v.ai) { traffic.updateAI(v, dt, player); if (v.dead || d > 520) { v.remove(); continue; } }
    else if (!v.player && !v.unit) {
      if (v.keep) { /* görev aracı uzakta da kalır */ } else if (v.parked && d > 240 && v.parked !== 'start') { traffic.parkSlots.delete(v.parked); v.remove(); continue; }
      else if ((!v.parked && d > 400) || (v.parked === 'start' && d > 1500)) { v.remove(); continue; }
      if (Math.abs(v.speed) > 0.05 || v.vx || v.vz) {
        v.vx = (v.vx || 0) * 0.96; v.vz = (v.vz || 0) * 0.96; v.speed *= 0.96; if (Math.hypot(v.vx, v.vz) < 0.02) { v.vx = v.vz = 0; }
        v.x += v.vx * dt; v.z += v.vz * dt; collide(v); v.place(dt);
      }
    }
    v.lod(v.player ? 0 : d, sky.night);
  }
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = 0.25;
    const moving = traffic.list.filter((v) => v.ai).length, parked = traffic.list.filter((v) => v.parked).length;
    if (moving < Q.cars) traffic.spawnMoving(player.x, player.z);
    if (parked < Q.parked) traffic.spawnParked(player.x, player.z);
  }
  // yolunu kapattığın sürücü bir süre sonra kornaya basar
  for (const v of traffic.list) if (v.ai && !v.out && Math.abs(v.speed) < 0.5) { const [fx, fz] = v.fwd(), dx = player.x - v.x, dz = player.z - v.z, ah = dx * fx + dz * fz; if (ah > 0 && ah < 11 && Math.abs(-dx * fz + dz * fx) < 2.6) { v.stuck = (v.stuck || 0) + dt; if (v.stuck > 2.2) { v.stuck = -Math.random() * 4; if (!player.vehicle && Math.random() < 0.45) driverSay(v, 'honk'); else snd.carHorn(v.x, v.z, v.type); } } else if (v.stuck) v.stuck = 0; }
  peds.update(dt, player.x, player.z); police.after(dt);
}
// ses: her karede dinleyici ve ortam
const camF = new THREE.Vector3(); let sirOn = false, stepK = 0, sndGreen = false, sndPeople = 0, greenT = 0;
function updateSound(dt) {
  camera.getWorldDirection(camF); snd.listen(camera.position.x, camera.position.z, camF.x, camF.z, dt);
  const under = !!metro.mode, v = player.vehicle, sp = v ? Math.abs(v.speed) : 0;
  greenT -= dt; if (greenT <= 0) { greenT = 0.5; sndGreen = !under && greenAt(player.x, player.z, 25); sndPeople = under ? metro.people.length * 1.6 : peds.list.reduce((n, p) => n + (Math.hypot(p.x - player.x, p.z - player.z) < 26 ? 1 : 0), 0); }
  if (!v) { const k = Math.floor(player.mesh.userData.phase * 2); if (k !== stepK) { stepK = k; if (player.speed > 0.5 && (player.onGround || under)) { const run = player.mesh.userData.r > 0.5; snd.step(player.x, player.z, run, run ? 0.42 : 0.34, !under && !world.nearestRoad(player.x, player.z, 2.5) && greenAt(player.x, player.z, 0) ? 'cim' : 'tas'); } } }
  if (!under) snd.traffic(traffic.list.filter((q) => q.ai), dt); else if (snd.cars.length) snd.traffic([], dt);
  { const me = v?.type === 'police' && v.siren ? v : null, L = under ? [] : police.units.filter((u) => u.v.siren).map((u) => u.v); if (me) L.push(me); if (!L.length && !police.heli?.on) { if (sirOn) { snd.quiet(); sirOn = false; } } else { sirOn = true; snd.sirens(L, me, !under && police.heli?.on ? police.heli : null, dt); } }
  snd.rain(under ? 0 : wx.rain, !!v && camMode !== 4); if (v?.type !== 'heli') snd.rotor(0);
  snd.ambient(dt, { night: sky.night, hour: gameMin / 60, weather, speed: sp, under, people: sndPeople, green: sndGreen });
}
const GREEN = new Set(['park', 'grass', 'wood', 'pitch', 'scrub', 'field', 'farm', 'cem', 'play']);
function greenAt(x, z, m) { const [cx, cz] = world.chunkOf(x, z); for (const a of world.agrid.get(world.ckey(cx, cz)) || []) if (GREEN.has(a.k) && x > a.bb[0] - m && x < a.bb[2] + m && z > a.bb[1] - m && z < a.bb[3] + m && (m > 0 || pip(x, z, a.p))) return true; return false; }
function update(dt) {
  if (metro.mode) { metro.update(dt, axes(), keys.ShiftLeft || keys.ShiftRight || input.run); police.under(dt); }
  else {
    if (player.vehicle) updateCar(dt); else updateFoot(dt);
    updateTraffic(dt); hoods.update(dt, player.x, player.z); metro.entrances(dt, player.x, player.z);
    // girişin içine yürüyünce metroya inilir
    if (!player.vehicle && !busy && !player.down && !player.held) { const d = metro.door(player.x, player.z); if (d && d.f < 1.35 && d.s < 1.2) return void metro.goDown(d.e); }
  }
  missions.update(dt);
  if (!missions.cur && !task && waypoint && !metro.mode && Math.hypot(waypoint.x - player.x, waypoint.z - player.z) < 15) { waypoint = null; gps = null; toast('Hedefe vardın', 1.2); }
  updateGps(dt);
  // saat / hava: gündüz 2 sn = 1 oyun dakikası (gün ~26 dk); gece 4 kat hızlı geçer (~5 dk)
  gameMin += dt * timeScale * (0.5 + 1.5 * sky.night); if (gameMin >= 1440) { gameMin -= 1440; G.day++; }
  updateWx(dt); if (!metro.mode) { guns.update(dt); damage.update(dt); updateRiders(); } shops?.update(dt); story?.update(dt); extra?.update(dt); phone?.update(dt);
  // yetenek harcanır, zamanla ve ustalıkla dolar
  if (player.ablOn) { player.abl -= dt / ((who === 'rifat' ? 0.75 : 0.32) * 9); if (player.abl <= 0 || !G.free() || (who === 'kadir' && !player.vehicle)) { player.abl = Math.max(0, player.abl); player.ablOn = false; G.slow('yetenek', 0); } } else player.abl = Math.min(1, player.abl + dt / 70);
  hudT -= dt; if (hudT <= 0) { hudT = 0.25; updateHud(); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  if (areaT > 0) { areaT -= dt; if (areaT <= 0) $('area').classList.remove('on'); }
  // mini harita: hareket ederken 15 Hz (telefonda 10), dururken 5 Hz (araç noktaları yine de güncellenir)
  miniT -= dt;
  if (miniT <= 0 && bmw.hidden) {
    const moved = Math.abs(player.x - miniLast.x) + Math.abs(player.z - miniLast.z) > 0.2 || Math.abs(camYaw - miniLast.yaw) > 0.005;
    miniT = moved ? (IS_TOUCH ? 1 / 10 : 1 / 15) : 1 / 5; miniLast.x = player.x; miniLast.z = player.z; miniLast.yaw = camYaw; drawMinimap();
  }
}
const setText = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
function updateHud() {
  { const n = police.stars, e = $('stars'), sure = police.seen || police.lost < 1 || !!player.held, k = `${n}|${sure}`; if (e.dataset.k !== k) { e.dataset.k = k; e.hidden = !n; e.classList.toggle('lost', !!n && !sure); e.setAttribute('aria-label', n ? `Aranma seviyesi: ${n}` : ''); [...e.children].forEach((c, i) => c.classList.toggle('on', i < n)); $('mapwrap').classList.toggle('pol', !!n); } }
  setText('money', '₺' + player.money.toLocaleString('tr-TR'));
  setText('clock', clockStr() + (wx.snow > 0.2 ? ' · Karlı' : wx.rain > 0.15 ? (WX[wx.k].g ? ' · Fırtına' : ' · Yağmurlu') : weather > 0.55 ? ' · Bulutlu' : weather > 0.3 ? ' · Parçalı bulutlu' : ' · Açık'));
  const h = hoods.at(player.x, player.z), hn = h ? hoodLabel(h) : 'Keçiören'; let hint = '';
  if (metro.mode) {
    const st = metro.status(); $('metrohud').hidden = false; metroHud(st); setText('stname', metro.mode === 'platform' ? metro.st[metro.k].n + ' istasyonu' : 'M4 metro hattı'); setText('stsub', hn);
    hint = metro.hint(IS_TOUCH);
  } else {
    $('metrohud').hidden = true;
    const r = world.nearestRoad(player.x, player.z, 14, (rr) => !!rr.n);
    setText('stname', r ? r.r.n : hn); setText('stsub', `${r ? hn + ' · ' : ''}Rakım ${Math.round(player.y + world.HMIN)} m`);
    // yeni mahalleye girince adını göster (sınırda gidip gelirken tekrarlama)
    if (h !== hoodSeen) { hoodT += 0.25; if (hoodSeen === null || hoodT > 1) { hoodSeen = h; hoodT = 0; if (h) { setText('area', hn); $('area').classList.add('on'); areaT = 3; snd.ui('semt', 0.55); } } } else hoodT = 0;
    const kt = player.vehicle && !player.down ? extra?.hint() || (spot() ? `${IS_TOUCH ? '' : 'E: '}${spot().t}` : '') : '';
    if (player.down || player.held) hint = ''; else if (kt) hint = kt;
    else if (police.stars && !police.seen && !player.vehicle && metro.door(player.x, player.z)) hint = `${IS_TOUCH ? 'METRO' : 'F'}: metroya inip saklan`;
    else if (!player.vehicle) {
      const d = metro.door(player.x, player.z);
      if (d) hint = `${IS_TOUCH ? 'METRO' : 'F'}: ${metro.st[d.e.k].n} metrosuna in (₺20)`;
      else if (traffic.list.some((v) => Math.hypot(v.x - player.x, v.z - player.z) < 6.5)) hint = IS_TOUCH ? 'BİN tuşuyla araca bin' : 'F ile araca bin';
      const sp = spot(); if (sp) hint = `${IS_TOUCH ? '' : 'E: '}${sp.t}`; const pd = sp ? null : nearPed(); if (pd && !IS_TOUCH && !d) hint = `E: ${pd.vendor ? 'simit al (₺15)' : 'konuş'}${hint ? ' · ' + hint : ''}`;
    }
  }
  const he = $('hint'); he.style.display = hint ? 'block' : 'none'; if (hint) setText('hint', hint);
  if (IS_TOUCH) { // düğmeler duruma göre: yalnız işe yarayanlar görünür
    const v = !!player.vehicle, T = metro.mode === 'train', P = metro.mode === 'platform';
    const heli = player.vehicle?.type === 'heli', gun = guns.gun && !metro.mode && (!v || guns.W.one), key = `${metro.mode}|${player.vehicle?.type}|${hint}|${gun}|${!!player.sky}`; $('tbA').classList.toggle('on', guns.aim); $('tbC').classList.toggle('on', player.crouch); if (key !== dockH) {
      $('touch').classList.toggle('heli', heli); $('touch').classList.toggle('araba', v && !heli); $('tbA').hidden = v || !gun; $('tbC').hidden = v || !!metro.mode; setText('tbP', gun ? 'ATEŞ' : 'VUR');
      dockH = key; setText('tbF', v || T ? 'İN' : P ? (/çıkış/.test(hint) ? 'ÇIK' : 'BİN') : metro.door(player.x, player.z) ? 'METRO' : 'BİN'); setText('tbJ', T ? 'ATLA' : heli ? 'YÜKSEL' : player.sky ? 'PARAŞÜT' : 'ZIPLA'); setText('tbB', heli ? 'ALÇAL' : 'FREN');
      $('tbJ').hidden = (v && !heli) || P; $('tbR').hidden = v || T; $('tbP').hidden = (v && !gun) || !!metro.mode; setText('tbH', player.vehicle?.lamps ? 'SİREN' : 'KORNA'); $('tbB').hidden = !v; $('tbH').hidden = !v || heli; if (!v) input.brake = false; if (v || metro.mode) input.jump = false;
    }
  }
  if (IS_TOUCH) { const q = spot(), pd = q ? null : nearPed(); $('tbT').hidden = !pd && !q; if (q) setText('tbT', q.b || 'KULLAN'); else if (pd) setText('tbT', pd.vendor ? 'SİMİT' : 'KONUŞ'); }
  missionUI();
}
function metroHud(st) {
  const key = st.k + '|' + st.to; const el = $('mline');
  if (el.dataset.k !== key) { el.dataset.k = key; el.replaceChildren(...metro.st.map((s, i) => { const d = document.createElement('span'); d.textContent = s.n; d.className = i === st.to ? 'next' : i === st.k ? 'cur' : ''; return d; })); }
  setText('mtext', st.text);
}
const METRO_ENV = { night: 0, warm: 0, day: 1 }; let envNow = METRO_ENV;
function render(dt, real = dt) {
  if (ctxLost) return;
  AQ.frame++;
  if (metro.mode) {
    const f = metro.camera(camera, camYaw, camPitch, dt, camDist); if (Math.abs(camera.fov - f) > 0.05) { camera.fov = f; camera.updateProjectionMatrix(); }
    renderer.toneMappingExposure = 1;
    if (post) { post.use(metro.scene); post.grade.uniforms.uSpeed.value = 0; post.render(dt, METRO_ENV); } else renderer.render(metro.scene, camera);
    return;
  }
  panelShift(real); if (photo) phone.camera(real); else if (story?.camera(real) || extra?.camera(real)) camInit = false; else updateCamera(guns.aiming ? Math.max(dt, real * 0.6) : dt || real * (ui.on?.side ? 1 : 0.0001)); camera.updateMatrixWorld(); frus.setFromProjectionMatrix(frusM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); peds.render(camera);
  const env = envNow = sky.update(gameMin, camera, player, dt, weather);
  buildings.skyHor.value.setRGB(0.95, 1 - env.warm * 0.3, 1.05 - env.warm * 0.55).multiplyScalar(0.05 + env.day * 1.15); buildings.skyZen.value.setRGB(0.3, 0.52, 0.95).multiplyScalar(0.04 + env.day);
  buildings.setNight(env.night); props.setNight(env.night); traffic.night = env.night;
  headMat.emissiveIntensity = 0.2 + env.night * 4 + (headlights ? 3 : 0);
  terrain.shared.uWet.value = wx.wet; terrain.shared.uSnow.value = wx.white; fx.update(dt, env, scene.fog?.density || Q.fog); fx.weather(dt, camera, wx.rain, wx.snow, env, false); if (wx.flash > 0) renderer.toneMappingExposure *= 1 + clamp(Math.sin(wx.flash * 17) * wx.flash, 0, 1) * 1.6;
  if (AQ.shadowSkip) renderer.shadowMap.needsUpdate = (AQ.frame & 1) === 0;
  if (post) { post.use(scene); post.grade.uniforms.uSpeed.value = player.vehicle ? clamp((Math.abs(player.vehicle.speed) - 18) / 25, 0, 1) : 0; post.render(dt, env); }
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
  if (metro.mode) metro.leave();
  if (!Number.isFinite(camYaw + camPitch)) { camYaw = 0; camPitch = 0.22; }
  // bozuk değer bir alandan ötekine yeniden bulaşmasın: tüm sayısal alanları temizle
  for (const o of v ? [player, v] : [player]) for (const k in o) if (typeof o[k] === 'number' && !Number.isFinite(o[k])) o[k] = 0;
  if (!good.ok) { good.x = spawn.x; good.z = spawn.z; good.y = world.ground(good.x, good.z, 3000); }
  if (v) { v.x = good.x; v.z = good.z; v.y = world.ground(good.x, good.z, good.y + 2); v.speed = v.vx = v.vz = 0; if (!Number.isFinite(v.heading)) v.heading = 0; if (v.vy !== undefined) v.vy = 0; v.place?.(0); }
  player.x = good.x; player.z = good.z; player.y = world.ground(good.x, good.z, good.y > 20 ? good.y + 2 : undefined); if (player.vy !== undefined) player.vy = 0;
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
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); post?.setSize(innerWidth, innerHeight); if (!bmw.hidden) redraw(); });
// başka ekrana taşınınca piksel oranı değişebilir
matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener?.('change', () => { AQ.basePR = Math.min(devicePixelRatio, Q.pr); setScale(AQ.scale); });

progress(1, 'Hazır! Keçiören seni bekliyor.');
camYaw = player.heading;
const sb = $('startbtn'); sb.hidden = false;
// Worker'sız ortamda kalan sesler başlangıç ekranında üretilir (normalde boş döner)
{ const id = setInterval(() => { if (started || snd.ready) return clearInterval(id); snd.pump(10); }, 40); }
// başlangıç ekranındayken sahnedeki malzemeleri arka planda derle (ilk görüşte takılmasın)
(async () => { for (let i = 0; i < 6 && !started; i++) { try { await renderer.compileAsync(scene, camera); } catch (e) {} await new Promise((r) => setTimeout(r, 1500)); } })();
// başlangıç yeri seçimi (yüklenen yerden farklıysa OYNA'ya basınca oraya taşınır)
let startSel = startAt; const markS = () => $('where').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.s === startSel)); $('where').hidden = false; markS();
$('where').onclick = (e) => { const s = e.target.dataset?.s; if (!STARTS[s]) return; startSel = s; try { localStorage.setItem('geciorenStart', s); } catch (err) {} markS(); };
// küfür ayarı
const markK = () => $('swear').querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.k === '1') === swearOn)); $('swear').hidden = false; markK();
$('swear').onclick = (e) => { const k = e.target.dataset?.k; if (!k) return; swearOn = k === '1'; try { localStorage.setItem('geciorenKufur', k); } catch (err) {} markK(); };
sb.onclick = async () => {
  if (started) return; $('loading').remove(); $('hud').hidden = false; if (IS_TOUCH) $('touch').hidden = false; started = true; snd.unlock(); setTimeout(() => snd.loadVoices(), 400); peds.fill(player.x, player.z); AQ.t0 = performance.now();
  if (!IS_TOUCH) canvas.requestPointerLock?.()?.catch?.(() => {});
  if (startSel !== startAt) { const s = STARTS[startSel]; await goTo(s.x, s.z, startSel === 'senlik' ? 'Şenlik Mahallesi' : 'FTZ AVM', s.hood); }
  toast('GEÇİÖREN\'E HOŞ GELDİN', 2.5);
  if (SOFT_GPU) setTimeout(() => toast('Donanım hızlandırma kapalı:\noyun yavaş çalışabilir', 4), 3200);
};
window.__game = { G, updateCamera, updateRiders, guns, damage, fx, ui, wx, setWx, wxRun: (s) => { for (let t = 0; t < s; t += 0.1) updateWx(0.1); }, get shops() { return shops; }, get story() { return story; }, get extra() { return extra; }, get phone() { return phone; }, get radio() { return radio; }, startSky, wound, nextCam, get camPitch() { return camPitch; }, get camMode() { return camMode; }, set camMode(m) { camMode = m; }, crouchKey, ability, police, punch, hurt, driverSay, setSwear: (b) => { swearOn = b; }, snd, sound: (dt) => updateSound(dt), talk, honk, world, player, traffic, peds, camera, scene, renderer, chunks, terrain, buildings, props, sky, post, THREE, toggleVehicle, setYaw: (y, p) => { camYaw = y; camPitch = p; lastLook = now + 1e6; }, setDist: (d) => { camDist = d; }, setTime: (m) => { gameMin = m; sky.lastEnv = -1e9; }, start: () => sb.onclick(), get started() { return started; }, AQ, setScale, degrade, drawMinimap, jobs: () => jobs.length + (active ? 1 : 0), stream, metro, missions, hoods, goTo, action, toggleMap, bm, Q, keys, input, get busy() { return busy; }, sim: (sec, dt = 0.05) => { for (let i = 0; i < sec / dt; i++) { if (busy) break; update(dt); } }, get gps() { return gps; }, get yaw() { return camYaw; }, setGps, selectHood, updateHud, startCar: () => startCar };
requestAnimationFrame(frame);
