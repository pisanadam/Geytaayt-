// Sokak hayatı: yürüyenler, sohbet edenler, çay içenler, kuyruktakiler, simitçi, top oynayan çocuklar, kediler, köpekler.
// Sahneler gerçek yerlere bağlıdır (kafe, market, banka, cami, okul, park, metro girişi); saat ilerledikçe değişir.
import * as THREE from 'three';
import { clamp, angDiff, hash, WALK, pip } from './world.js';
import { Crowd, Anim, animalModel, makeAnimal } from './crowd.js';
import { HumanCrowd, humanModel, makeLook, F } from './human.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)], rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
const CARRY = new Set(['walk', 'idle', 'run', 'listen', 'walkCall']); // poşet ve baston yalnız kol aşağıdayken görünür
const faceTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));

// ---------------------------------------------------------------- sözler
const L = {
  chat: ['Bu sene kış sert geçecek diyorlar.', 'Bizim oğlan askerden geldi, elhamdülillah.', 'Dün akşam maçı izledin mi?', 'Domates yine zamlanmış.', 'Asansör bir haftadır bozuk, dördüncü kata yürüyoruz.', 'Akşama bize gelin, çay demleriz.', 'Kombi yine su akıtıyor.', 'Yokuşu çıkana kadar nefesim kesildi.', 'Düğün ne zaman, düğün?', 'Doktor yürüyüş yap dedi, işte yürüyoruz.', 'Bizim apartmanın yöneticisi yine toplantı istiyor.', 'Şu ağacı gördün mü, nasıl açmış.', 'Kızım üniversiteyi kazandı!', 'Aidatı ödedin mi sen?', 'Pazara erken gitmek lazım.', 'Vallahi ben de aynısını dedim.', 'Yok canım, olur mu öyle şey!', 'Eskiden buralar hep bağdı.'],
  tea: ['Bir çay daha söyle.', 'Okey dönelim mi?', 'Çay tavşan kanı olmuş.', 'Eskiden Ankara’nın kışı bir başkaydı.', 'Şekeri az koy, doktor kızıyor.', 'Emekli maaşı yattı mı?', 'Hesaplar benden bugün.', 'Bu yokuşta araba mı dayanır.', 'Dört kişi olduk, tamamız.', 'Demli olsun demli!'],
  phone: ['Alo? Metrodan çıktım, geliyorum.', 'Ekmek alayım mı gelirken?', 'Beş dakikaya oradayım.', 'Sesin gelmiyor, alo?', 'Tamam anne, tamam.', 'Dutluk’tayım şu an.', 'Akşam ne pişirdin?', 'Toplantı uzadı, kusura bakma.'],
  kid: ['Pas at, pas!', 'Gooool!', 'Bana bana!', 'Ofsayttı o!', 'Kaleye geç!', 'Annem çağırıyor!', 'Son gol kazanır!'],
  simit: ['Taze simiiit!', 'Simitçiii! Çıtır çıtır!', 'Sıcak simit var!', 'Gevrek bunlar gevrek!'],
  market: ['Gel abla gel, taze bunlar!', 'Domatesin iyisi burada!', 'Seç al, seç al!', 'Üç kilosu elli!'],
  queue: ['Sıra bende miydi?', 'Kart makinesi bozuk galiba.', 'Buyurun siz geçin.', 'Çok mu bekledik ya.'],
  elder: ['Vakit de yaklaştı.', 'Dizler tutmuyor artık evlat.', 'Allah sağlık versin.', 'Güneş iyi geldi.', 'Bizim torun da çok yaramaz.'],
  bump: ['Önüne baksana!', 'Yavaş kardeşim!', 'Hoop, dikkat!', 'Pardon ya.', 'Ne bu acele?', 'Ayağıma bastın!'],
  honk: ['Ne basıyorsun kornaya!', 'Duyduk, duyduk!', 'Sağır mıyız biz?', 'Bekle iki dakika!', 'Tatile mi yetişiyorsun?'],
  scare: ['Aman dikkat!', 'Kaçın!', 'Eyvah!', 'Deli misin sen!', 'Oha!', 'Yavaş gitsene!'],
  hit: ['Plakanı aldım!', 'Belediyeye şikâyet edeceğim!', 'Gözün kör mü senin?', 'Ayy, belim!'],
  eject: ['Hayırdır kardeşim?!', 'Arabam! Dur, nereye!', 'Taksitleri bitmedi daha!'],
  hello: ['Merhaba, hayırdır?', 'Buyur kardeşim.', 'Selam, kolay gelsin.', 'Efendim?', 'Hoş geldin.'],
  kidHello: ['Abi sen bu mahalleden misin?', 'Bizimle top oynar mısın?', 'Annem yabancılarla konuşma dedi.', 'Arabayı sen mi sürüyorsun abi?'],
  night: ['Bu saatte dışarıda ne yapıyorsun?', 'Hava da serinledi iyice.', 'Son metroya yetişeceğim.'],
  bye: ['Hadi bana müsaade.', 'Kendine dikkat et.', 'Kolay gelsin.', 'Selametle.'],
};
// kızınca söylenenler: sert (küfürlü) ve yumuşak. Başlangıç ekranındaki "Küfür" ayarı hangisinin kullanılacağını seçer
const SW = {
  bump: ['Önüne baksana lan!', 'Kör müsün be?!', 'Yavaş ulan, hayvan gibi çarptın!', 'Hassiktir, omzum!', 'Ne itiyorsun lan öküz?', 'Çekil git be!', 'Yolun ortasında koşma lan, manyak!'],
  honk: ['Ne basıyorsun lan kornaya!', 'O kornanı sokarım bir tarafına!', 'Siktir git, bekle iki dakika!', 'Sağır mıyız ulan!', 'Bas bas, bir bok değişmiyor!', 'Kornan batsın, hıyar!'],
  near: ['Hassiktir! Ezecektin lan!', 'Ehliyeti kasaptan mı aldın ulan?!', 'Manyak mısın lan sen?!', 'Yavaş git şerefsiz!', 'Allah belanı versin!', 'Öküz gibi sürüyorsun be!', 'Babanın yolu mu lan burası?!'],
  hit: ['Belim lan, belim! Şerefsiz!', 'Ulan beni ezdin, it herif!', 'Hassiktir, bacağım!', 'Bittin oğlum sen, plakanı aldım!', 'Gözün kör mü, hayvan herif!', 'Ağzına sıçayım senin sürüşünün!'],
  punch: ['Ne vuruyorsun lan?!', 'Sen kime vuruyorsun şerefsiz!', 'Şimdi sıçtın işte!', 'Vay it oğlu it!', 'Ulan ben seni var ya!', 'Hassiktir, dişim!'],
  fight: ['Gel gel, kaçma lan!', 'Bir tane daha ister misin?', 'Ağzını burnunu kırarım!', 'Nereye kaçıyorsun lan korkak!', 'Dişlerini yerden toplarsın!', 'Gel lan buraya, gel!'],
  car: ['İn lan aşağı!', 'İn o arabadan, in!', 'Sıkıyorsa in de konuşalım lan!', 'Arabadan inmeye götün yemiyor mu?'],
  win: ['Siktir git şimdi!', 'Bir daha görmeyeyim seni buralarda!', 'Hadi yallah, yürü git!', 'Aklın başına gelsin, hıyar!'],
  steal: ['Arabam! İn lan aşağı, hırsız!', 'Siktir, arabamı çaldı! Polis!', 'Dur ulan! Taksidi bitmedi daha!', 'Hırsız var! Şerefsiz herif!'],
  crash: ['Kör müsün lan, koskoca arabayı görmüyor musun?!', 'Bu tamponu kim ödeyecek ulan?!', 'Boyası daha yeniydi, hayvan herif!', 'O ehliyeti sana verenin ben…!', 'Ne yaptın lan arabaya, öküz!'],
  talk: ['Yeter be, başımın etini yedin!', 'Siktir git, işim gücüm var!', 'Ne konuşup duruyorsun lan?', 'Bas git, hıyar!'],
  flee: ['İmdat! Manyak var!', 'Polis çağırın, polis!', 'Bırak lan beni!', 'Vuruyor lan bu!'],
  old: ['Elin kırılsın inşallah!', 'Terbiyesiz! Utanmıyor musun?', 'Eşek sıpası seni!', 'Allah belanı versin senin!', 'Bacak kadar boyunla kime artistlik yapıyorsun!', 'Boyun posun devrilsin!'],
}, SOFT = {
  bump: L.bump, honk: L.honk, near: L.scare, hit: L.hit, punch: ['Ne vuruyorsun ya?!', 'Sen kime vuruyorsun!', 'Ayıp ayıp!', 'Dişim!'], fight: ['Gel gel, kaçma!', 'Bir tane daha ister misin?', 'Nereye kaçıyorsun?'], car: ['İn aşağı!', 'İn o arabadan, in!', 'İn de konuşalım!'], win: ['Bir daha görmeyeyim seni buralarda!', 'Hadi yürü git!'],
  steal: L.eject, crash: ['Kör müsün kardeşim!', 'Sigortan var mı senin?', 'Ehliyeti nereden aldın?', 'Allah’ım sen sabır ver!'], talk: ['Yeter artık, işim gücüm var!', 'Ne çok konuştun ya!'], flee: ['İmdat!', 'Polis çağırın, polis!'], old: ['Elin kırılsın inşallah!', 'Terbiyesiz! Utanmıyor musun?', 'Eşek sıpası seni!'],
};
const KIDS = ['Anneee!', 'Abi ne yapıyorsun ya!', 'Seni babama söyleyeceğim!', 'Kaçın kaçın!'];
const COPL = ['Buyur vatandaş, bir sorun mu var?', 'Rutin kontrol, devam edin.', 'Kimliğin yanında mı senin?', 'Buralarda hırsızlık arttı, arabanı kilitle.', 'Dağılalım arkadaşlar, dağılalım.'];
export { L as LINES };

// ---------------------------------------------------------------- sahne eşyaları (masa, tabure, simit arabası, bank, top)
function propGeo(list) {
  const pos = [], nor = [], col = [];
  for (const [g0, hex, x, y, z] of list) { const g = g0.index ? g0.toNonIndexed() : g0; g.translate(x || 0, y || 0, z || 0); const c = new THREE.Color(hex), p = g.attributes.position; pos.push(...p.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < p.count; i++) col.push(c.r, c.g, c.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
const PROPS = {
  table: () => propGeo([[box(0.78, 0.04, 0.78), '#7a4a2a', 0, 0.68], [box(0.7, 0.05, 0.7), '#5a3520', 0, 0.64], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [box(0.05, 0.64, 0.05), '#4a2c1a', a * 0.32, 0.32, b * 0.32]), ...[[-0.24, -0.1], [0.22, 0.12], [0.05, -0.25], [-0.08, 0.24]].flatMap(([a, b]) => [[cyl(0.05, 0.045, 0.012), '#f2efe8', a, 0.706, b], [cyl(0.022, 0.018, 0.07, 7), '#8f2508', a, 0.745, b]]), [cyl(0.07, 0.08, 0.02), '#d8d8d8', 0, 0.71, 0]]),
  stool: () => propGeo([[box(0.34, 0.05, 0.34), '#2f5f8f', 0, 0.43], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [box(0.035, 0.42, 0.035), '#6a4a30', a * 0.14, 0.21, b * 0.14])]),
  cart: () => { const l = [[box(1.5, 0.5, 0.72), '#c1272d', 0, 0.72], [box(1.56, 0.04, 0.78), '#f4efe4', 0, 0.99], [box(1.44, 0.34, 0.02), '#bcd6de', 0, 1.18, 0.34], [box(0.02, 0.34, 0.66), '#bcd6de', -0.71, 1.18], [box(0.02, 0.34, 0.66), '#bcd6de', 0.71, 1.18]]; for (const x of [-0.72, 0.72]) for (const z of [-0.34, 0.34]) l.push([box(0.035, 1.15, 0.035), '#8a8a8a', x, 1.55, z]); for (let i = 0; i < 6; i++) l.push([box(0.28, 0.05, 1.0), i % 2 ? '#f4efe4' : '#c1272d', -0.7 + i * 0.28, 2.14]); for (const x of [-0.5, 0.5]) l.push([cyl(0.26, 0.26, 0.05, 14).rotateX(Math.PI / 2), '#222222', x, 0.28, 0.38], [cyl(0.2, 0.2, 0.06, 10).rotateX(Math.PI / 2), '#c9c9c9', x, 0.28, 0.38]); for (let i = 0; i < 15; i++) l.push([new THREE.TorusGeometry(0.075, 0.026, 5, 9).rotateX(Math.PI / 2 - 0.25), i % 2 ? '#b8722c' : '#a5611f', -0.56 + (i % 5) * 0.28, 1.05 + Math.floor(i / 5) * 0.045, -0.2 + Math.floor(i / 5) * 0.2]); return propGeo(l); },
  bench: () => propGeo([...[0, 1, 2].map((i) => [box(1.7, 0.04, 0.12), '#8a5a34', 0, 0.45, -0.14 + i * 0.14]), ...[0, 1].map((i) => [box(1.7, 0.1, 0.035), '#8a5a34', 0, 0.66 + i * 0.16, 0.24]), ...[-0.7, 0.7].flatMap((x) => [[box(0.06, 0.45, 0.42), '#3a3f44', x, 0.22, 0], [box(0.06, 0.5, 0.05), '#3a3f44', x, 0.65, 0.23]])]),
  stall: () => { const l = [[box(2.2, 0.06, 1.0), '#8a5a34', 0, 0.82], [box(2.1, 0.76, 0.9), '#5a7a4a', 0, 0.4], [box(2.5, 0.05, 1.5), '#2e7d32', 0, 2.2]]; for (const x of [-1.15, 1.15]) for (const z of [-0.65, 0.65]) l.push([box(0.04, 2.2, 0.04), '#9a9a9a', x, 1.1, z]); const c = ['#c62828', '#e88b1a', '#558b2f', '#f2c12e', '#6a2c6e', '#8bc34a']; for (let i = 0; i < 24; i++) l.push([new THREE.IcosahedronGeometry(0.1, 0), c[Math.floor(i / 4)], -0.95 + (i % 12) * 0.173, 0.91, i < 12 ? -0.2 : 0.2]); return propGeo(l); },
  ball: () => propGeo([[new THREE.IcosahedronGeometry(0.12, 1), '#f4f4f4']]),
};
class Props {
  constructor(scene, shadows) { this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); this.m = {}; for (const [k, f] of Object.entries(PROPS)) { const n = k === 'stool' ? 48 : k === 'ball' ? 8 : 16, m = this.m[k] = new THREE.InstancedMesh(f(), this.mat, n); m.frustumCulled = false; m.count = 0; m.visible = false; m.castShadow = shadows; m.receiveShadow = true; m.name = 'npc_' + k; m.userData.max = n; scene.add(m); } }
  // spots: etkin sahneler
  rebuild(spots) { const M = new THREE.Matrix4(); for (const k in this.m) { if (k === 'ball') continue; const m = this.m[k]; m.count = 0; for (const s of spots) for (const p of s.props) if (p.k === k && m.count < m.userData.max) m.setMatrixAt(m.count++, M.makeRotationY(p.h).setPosition(p.x, p.y, p.z)); m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } }
  balls(spots) { const m = this.m.ball, M = new THREE.Matrix4(); m.count = 0; for (const s of spots) if (s.ball && m.count < 8) m.setMatrixAt(m.count++, M.makeRotationX(s.ball.a).setPosition(s.ball.x, s.ball.y, s.ball.z)); m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
}

const idleOf = (L, s) => { const r = hash(Math.floor(s * 1e6) + 311); return L.kid ? 'idle' : L.fem ? (r < 0.65 ? 'idle' : r < 0.85 ? 'listen' : 'belde') : L.old ? (r < 0.6 ? 'behind' : 'idle') : r < 0.4 ? 'idle' : r < 0.75 ? 'cepte' : r < 0.9 ? 'listen' : 'belde'; };
const KIND_OF = { cafe: 'tea', outdoor_seating: 'tea', restaurant: 'tea', fast_food: 'tea', pastry: 'tea', supermarket: 'shop', convenience: 'shop', bakery: 'shop', kiosk: 'shop', butcher: 'shop', greengrocer: 'shop', pharmacy: 'shop', clothes: 'shop', mobile_phone: 'shop', hairdresser: 'shop', electronics: 'shop', clinic: 'shop', atm: 'queue', bank: 'queue', post_office: 'queue', place_of_worship: 'elders', school: 'kids', kindergarten: 'kids', marketplace: 'market', taxi: 'drivers', hospital: 'shop', townhall: 'shop', mall: 'crowd' };
// hangi saatte hangi sahne: [açılış, kapanış]
const HOURS = { tea: [8, 24], shop: [8, 22], queue: [8, 21], elders: [8, 21], kids: [8, 18], market: [8, 19], drivers: [6, 24], ball: [9, 20], park: [8, 21], metro: [6, 24], crowd: [10, 22], street: [7, 23] };

export class Pedestrians {
  // api: { player, wallOf(poi), ents(), hour(), sound(), bubble(pd, text, dur), visible(x, y, z, r), info() }
  constructor(world, scene, Q, api) {
    this.w = world; this.scene = scene; this.Q = Q; this.api = api; this.list = []; this.animals = []; this.spots = []; this.frame = 0; this.spotT = 0; this.chatT = 3; this.spawnT = 0;
    const lq = !Q.shadows; this.R = lq ? 105 : 150;
    this.crowd = new HumanCrowd(scene, humanModel(), { max: Q.peds + 24, near: lq ? 3.5 : Q.ao ? 9 : 6, mid: lq ? 11 : Q.ao ? 26 : 17, shadows: Q.shadows, blob: lq });
    this.zoo = new Crowd(scene, animalModel(), { max: 14, maxHi: 6, hiDist: lq ? 8 : 16, shadows: Q.shadows, blob: lq, name: 'hayvan' });
    this.props = new Props(scene, Q.shadows);
    this.ends = new Map(); this.walk = world.roads.filter((r) => WALK.has(r.t) && !r.tu && !r.br && r.t !== 'motorway' && r.t !== 'trunk'); this.walkSet = new Set(this.walk);
    for (const r of this.walk) { if (!r.id) continue; for (const id of [r.id[0], r.id[r.id.length - 1]]) { let a = this.ends.get(id); if (!a) this.ends.set(id, a = []); a.push(r); } }
    // sahne adayları, 100 m'lik ızgarada
    this.cand = new Map(); const put = (c) => { const k = Math.floor(c.x / 100) + ',' + Math.floor(c.z / 100); let a = this.cand.get(k); if (!a) this.cand.set(k, a = []); a.push(c); c.s = hash(Math.round(c.x * 7 + c.z * 13)); };
    for (const p of world.pois) { const t = KIND_OF[p.k]; if (t) put({ t, x: p.x, z: p.z, poi: p }); }
    for (const a of world.areas) { if (a.k !== 'park' && a.k !== 'play' && a.k !== 'pitch') continue; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); } if ((x1 - x0) * (z1 - z0) < 200) continue; const n = a.k === 'park' ? clamp(Math.round((x1 - x0) * (z1 - z0) / 5000), 1, 5) : 1; for (let i = 0; i < n; i++) put({ t: a.k === 'park' && (i & 1 || hash(Math.round(x0) + i) < 0.5) ? 'park' : 'ball', x: x0 + (x1 - x0) * (0.25 + 0.5 * hash(Math.round(x0 * 3) + i * 7)), z: z0 + (z1 - z0) * (0.25 + 0.5 * hash(Math.round(z0 * 5) + i * 11)), area: a }); }
    for (const rd of this.walk) { if (!rd.drive || rd.t === 'service') continue; const p = rd.p; let acc = 30; for (let i = 0; i + 3 < p.length; i += 2) { const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); let at = 60 - acc; for (; at < L; at += 60) { const t = at / L, x = p[i] + (p[i + 2] - p[i]) * t, z = p[i + 1] + (p[i + 3] - p[i + 1]) * t; if (hash(Math.round(x * 3 + z * 5)) < 0.42) put({ t: 'street', x, z, rd, i, tt: t }); } acc = (acc + L) % 60; } }
    this.metroDone = false; this.put = put;
  }
  // ---------- kişi ----------
  person(kind, x, z, h, clip, opt = {}) {
    const seed = opt.seed ?? Math.random(), look = makeLook(seed, kind, opt.add || 0, opt.not || 0);
    const pd = { x, z, y: this.w.ground(x, z), h, look, kind, an: new Anim(this.crowd.clips, clip, Math.random(), { idle: idleOf(look, seed) }), gaze: [0, 0], jaw: 0, gx: 0, gz: 0, mode: 'spot', speed: rnd(1.05, 1.6) * (look.old ? 0.68 : look.kid ? 0.95 : 1), v: 0, knock: 0, vy: 0, kx: 0, kz: 0, flee: 0, wait: 0, tilt: 0, base: null, say: 0, act: 0, n: this.frame + Math.floor(Math.random() * 60), seed, rowA: 0, rowB: 0, w: 0 };
    pd.brave = hash(Math.floor(seed * 1e6) + 77) < (look.kid ? 0 : kind === 'cop' ? 1 : look.fem ? (look.old ? 0.05 : 0.22) : look.old ? 0.15 : 0.55); pd.cop = kind === 'cop'; pd.hp = pd.cop ? 4 : 3; pd.mad = 0; pd.sd = 1;
    pd.voice = { p: look.kid ? rnd(260, 330) : look.fem ? (look.old ? rnd(165, 190) : rnd(185, 235)) : look.old ? rnd(105, 135) : rnd(92, 132), f: look.kid ? 1.34 : look.fem ? 1.17 : rnd(0.94, 1.04), old: look.old };
    this.list.push(pd); return pd;
  }
  drop(pd) { const i = this.list.indexOf(pd); if (i >= 0) this.list.splice(i, 1); pd.gone = true; }
  free(x, z, r = 0.35) { const w = this.w; if (w.insideBuilding(x, z) || w.insideBuilding(x + r, z) || w.insideBuilding(x - r, z) || w.insideBuilding(x, z + r) || w.insideBuilding(x, z - r)) return false; return !w.nearestRoad(x, z, 0.35, (q) => q.drive && !q.tu); }

  // ---------- yürüyenler ----------
  spawn(px, pz, fill) {
    const w = this.w, R = this.R;
    for (let tries = 0; tries < 14; tries++) {
      const a = Math.random() * TAU, d0 = fill ? rnd(7, R) : rnd(20, R), nr = w.nearestRoad(px + Math.cos(a) * d0, pz + Math.sin(a) * d0, 30, (r) => this.walkSet.has(r)); if (!nr) continue;
      const r = nr.r, h = this.api.hour(), kid = Math.random() < (h > 7 && h < 21 ? 0.1 : 0), q = Math.random(), kind = kid ? pick(['boy', 'girl']) : q < 0.022 ? 'cop' : q < 0.42 ? 'man' : q < 0.8 ? 'woman' : q < 0.92 ? 'elder' : 'granny';
      const side0 = r.drive ? (Math.random() < 0.5 ? -1 : 1) * (r.w / 2 + rnd(1.1, 1.9)) : (Math.random() - 0.5) * r.w * 0.5, s = { r, i: nr.i, t: nr.t, dir: Math.random() < 0.5 ? 1 : -1, side: side0 }, [x, z, hd] = this.target(s), d = Math.hypot(x - px, z - pz);
      if (d < (fill ? 5 : 16) || d > R + 15 || w.insideBuilding(x, z) || (!fill && d < 62 && this.api.visible(x, w.ground(x, z) + 0.9, z, 1.5))) continue;
      const cop = kind === 'cop', call = !kid && q > 0.2 && Math.random() < 0.13, bag = !cop && Math.random() < 0.24 ? F.bag : 0, pack = kid || (!cop && Math.random() < 0.1) ? F.pack : 0, pd = this.person(kind, x, z, hd, call ? 'walkCall' : 'walk', { add: bag | pack | (call ? F.phone : 0) });
      Object.assign(pd, { mode: 'walk', call, side0, jog: !call && !bag && !pd.look.old && !kid && Math.random() < 0.03 }, s); if (pd.jog) pd.speed = 3.7;
      // birlikte yürüyenler
      if (!pd.jog && !call && (cop || Math.random() < 0.34)) { const n = !cop && Math.random() < 0.25 ? 2 : 1; for (let k = 1; k <= n && this.list.length < this.cap + 4; k++) { const m = this.person(cop ? 'cop' : k === 2 || (kind !== 'man' && Math.random() < 0.3) ? pick(['boy', 'girl']) : pick(['man', 'woman', kind]), x, z, hd, 'walk', {}), lat = Math.sign(side0 || 1) * (k === 1 ? 0.72 : -0.66); Object.assign(m, { mode: 'walk', lead: pd, lat, side0: side0 + lat, r, i: nr.i, t: nr.t, dir: s.dir, side: side0 + lat }); [m.x, m.z] = this.target(m); m.y = w.ground(m.x, m.z); } pd.speed = Math.min(pd.speed, 1.15); }
      return pd;
    }
    return null;
  }
  // yol parametresinden nokta + yön
  target(s) {
    const p = s.r.p, n = p.length / 2, i = clamp(s.i / 2, 0, n - 2) * 2, ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l;
    s.segL = l; return [ax + (bx - ax) * s.t - uz * s.side, az + (bz - az) * s.t + ux * s.side, Math.atan2(-ux * s.dir, -uz * s.dir)];
  }
  advance(pd, dist) {
    pd.t += pd.dir * dist / (pd.segL || 1); const n = pd.r.p.length / 2; if (pd.t <= 1 && pd.t >= 0) return;
    const ni = pd.i + pd.dir * 2;
    if (pd.t > 1 && ni / 2 <= n - 2) { pd.i = ni; pd.t = 0; pd.side = pd.side0; }
    else if (pd.t < 0 && ni >= 0) { pd.i = ni; pd.t = 1; pd.side = pd.side0; }
    else {
      const id = pd.dir > 0 ? pd.r.id?.[pd.r.id.length - 1] : pd.r.id?.[0], opts = (this.ends.get(id) || []).filter((r) => r !== pd.r);
      if (opts.length && Math.random() < 0.9) { const nr = pick(opts), st = nr.id[0] === id; pd.r = nr; pd.dir = st ? 1 : -1; pd.i = st ? 0 : (nr.p.length / 2 - 2) * 2; pd.t = st ? 0 : 1; pd.side = pd.side0 = nr.drive ? Math.sign(pd.side0 || 1) * (nr.w / 2 + 1.5) : 0; }
      else { pd.dir *= -1; pd.t = clamp(pd.t, 0, 1); pd.wait = rnd(0.5, 4); }
    }
  }
  toWalk(pd) {
    if (pd.home && !pd.home.player) { pd.mode = 'home'; pd.ht = 12; return; } // arabasından inmişse önce arabasına döner
    const nr = this.w.nearestRoad(pd.x, pd.z, 30, (r) => this.walkSet.has(r)); pd.spot = null; pd.base = null; pd.lead = null; if (!nr) { pd.mode = 'idle'; pd.an.play('idle'); return; }
    pd.r = nr.r; pd.i = nr.i; pd.t = nr.t; pd.dir = Math.random() < 0.5 ? 1 : -1; const p = nr.r.p, ax = p[nr.i], az = p[nr.i + 1], bx = p[nr.i + 2], bz = p[nr.i + 3], l = Math.hypot(bx - ax, bz - az) || 1;
    const sd = -(pd.x - nr.qx) * (bz - az) / l + (pd.z - nr.qz) * (bx - ax) / l; pd.side = clamp(sd, -14, 14); pd.side0 = nr.r.drive ? (Math.sign(sd) || 1) * (nr.r.w / 2 + 1.5) : 0; pd.mode = 'walk'; pd.speed = Math.max(1.1, Math.min(pd.speed, 1.6));
  }
  // tehlikeden kaç / çömel
  run(pd, x, z, secs, scared) {
    if (pd.knock > 0) return; if (pd.spot) this.leaveSpot(pd); let dx = pd.x - x, dz = pd.z - z; const l = Math.hypot(dx, dz) || 1, a = Math.atan2(dz / l, dx / l) + rnd(-0.5, 0.5);
    pd.mode = 'free'; pd.lead = null; pd.dx = Math.cos(a); pd.dz = Math.sin(a); pd.flee = secs; pd.speed = pd.look.old ? 2.4 : rnd(3.8, 5.2); pd.an.play(scared && Math.random() < 0.6 ? 'scared' : 'run', 0.15);
  }
  // yere düş (araba çarptı ya da yumrukla devrildi)
  knock(pd, secs, vx, vz, vy, why = 'hit') { pd.kw = why; if (pd.spot) this.leaveSpot(pd); pd.k0 = pd.knock = secs; pd.kx = vx; pd.kz = vz; pd.vy = vy; pd.mode = pd.mode === 'duty' || pd.mode === 'fight' || pd.mode === 'home' ? pd.mode : 'idle'; }
  // ---------- öfke ----------
  swear(pd, why, dur = 2.1, vol = 1) { const S = this.api.swear() ? SW : SOFT, old = pd.look.old && Math.random() < 0.6; this.speak(pd, pick(pd.look.kid ? KIDS : old ? S.old : S[why]), dur, vol, 1); }
  // kızdır: söver; cesursa ve yeterince kızdıysa üstüne yürür, değilse kaçar
  anger(pd, why, lvl = 1, secs = 12) {
    if (pd.knock > 0 || pd.mode === 'duty') return; if (pd.look.kid) { this.swear(pd, why); this.run(pd, this.api.player.x, this.api.player.z, 3, true); return; }
    pd.mad = Math.min(5, pd.mad + lvl); pd.madT = 25; const P = this.api.player;
    if (pd.mode === 'fight') { if (pd.say <= 0.6) this.swear(pd, why); return; }
    if (pd.brave && !pd.cop && pd.mad >= 2) { this.swear(pd, why); this.fight(pd, secs); return; }
    if (lvl >= 2) { this.swear(pd, Math.random() < 0.5 ? why : 'flee'); this.run(pd, P.x, P.z, rnd(3, 5), true); return; }
    this.swear(pd, why); pd.react = 2.4; pd.h2 = faceTo(pd.x, pd.z, P.x, P.z); if (!/sit|tea/i.test(pd.an.name)) pd.an.play('angry', 0.2);
  }
  fight0() { for (const p of [...this.list]) if (p.mode === 'fight' || p.mode === 'home') { if (p.home) p.home.out = null; this.drop(p); } }
  fight(pd, secs = 12) { if (pd.spot) this.leaveSpot(pd); pd.lead = null; pd.mode = 'fight'; pd.ft = secs; pd.hitT = rnd(0.5, 0.9); pd.imp = 0; pd.react = 0; pd.hold = 0; pd.cower = 0; pd.call = false; pd.look.a[2] &= ~F.phone; }
  // oyuncunun yumruğu; geriye vurulanın türü
  struck(pd, fx, fz) {
    const S = this.api.sound(); if (pd.look.kid) { this.swear(pd, 'flee'); this.run(pd, pd.x - fx, pd.z - fz, 4, true); return 'kid'; }
    S?.at('yumruk', pd.x, pd.z, { vol: 1, ref: 9 }); pd.hp--; pd.mad = Math.max(pd.mad, 2); pd.madT = 25; pd.cuss = 0;
    if (pd.hp <= 0) { pd.hp = pd.cop ? 4 : 2; pd.brave = false; this.knock(pd, pd.cop ? 5 : 7, fx * 2.6, fz * 2.6, 1.6, 'punch'); S?.voice('Ahh!', pd, 1); if (pd.mode === 'fight') pd.mode = 'idle'; }
    else { if (!this.w.insideBuilding(pd.x + fx * 0.5, pd.z + fz * 0.5)) { pd.x += fx * 0.35; pd.z += fz * 0.35; } if (!pd.cop) this.anger(pd, 'punch', 2, 16); pd.stag = 0.45; pd.an.play('stagger', 0.06); }
    let n = 0; for (const q of this.list) { const d = Math.hypot(q.x - pd.x, q.z - pd.z); if (q === pd || d > 11 || q.cop || q.knock > 0 || q.mode === 'free' || q.mode === 'fight' || q.mode === 'home') continue; if (Math.random() < 0.4) { this.run(q, pd.x, pd.z, rnd(2, 4), true); if (!n++) this.swear(q, 'flee', 1.8); } else { q.react = 3; q.h2 = faceTo(q.x, q.z, pd.x, pd.z); } }
    return pd.cop ? 'cop' : 'ped';
  }
  // hedefe yürü/koş; bina duvarında kenardan dolan
  go(pd, tx, tz, sp, dt) {
    const w = this.w, dx = tx - pd.x, dz = tz - pd.z, l = Math.hypot(dx, dz); if (l < 1e-3) return 0; const a0 = Math.atan2(dz, dx), st = Math.min(l, sp * dt);
    for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6]) { const a = a0 + o * pd.sd, c = Math.cos(a), s = Math.sin(a); if (w.insideBuilding(pd.x + c * 0.7, pd.z + s * 0.7) || w.insideBuilding(pd.x + c * 0.35, pd.z + s * 0.35)) continue; if (o < 0) pd.sd *= -1; pd.x += c * st; pd.z += s * st; pd.h2 = Math.atan2(-c, -s); pd.v = sp; return l; }
    return l;
  }
  // kovalayanlar/kavgacılar iç içe girmesin
  apart(pd) { for (const q of this.list) { if (q === pd || (q.mode !== 'duty' && q.mode !== 'fight') || q.knock > 0) continue; const dx = pd.x - q.x, dz = pd.z - q.z, l = Math.hypot(dx, dz); if (l < 0.85 && l > 1e-3) { const m = (0.85 - l) * 0.5, nx = pd.x + dx / l * m, nz = pd.z + dz / l * m; if (!this.w.insideBuilding(nx, nz)) { pd.x = nx; pd.z = nz; } } } }
  updateFight(pd, dt, d) {
    const P = this.api.player, V = P.vehicle; pd.ft -= dt; pd.v = 0;
    if (pd.stag > 0) { pd.stag -= dt; return; }
    if (pd.ft <= 0 || d > 30 || P.down || P.held) { pd.mad = Math.min(pd.mad, 1); if (d < 22) this.swear(pd, P.down ? 'win' : pd.home ? 'crash' : 'win'); if (pd.home) { pd.mode = 'home'; pd.ht = 12; } else { pd.mode = 'idle'; pd.hold = 1.8; pd.h2 = faceTo(pd.x, pd.z, P.x, P.z); pd.an.play('angry', 0.2); } return; }
    if (pd.imp > 0) { pd.imp -= dt; if (pd.imp <= 0 && !V && d < 1.55) this.api.hurt(rnd(5, 9), pd); }
    const reachD = V ? V.T.W / 2 + 0.75 : 1.05; let tx = P.x, tz = P.z, far = d;
    if (V) { const [fx, fz] = V.fwd(), s = -((pd.x - V.x) * -fz + (pd.z - V.z) * fx) > 0 ? 1 : -1; tx = V.x + fz * reachD * s; tz = V.z - fx * reachD * s; far = Math.hypot(tx - pd.x, tz - pd.z) + 0.7; }
    if (far > (V ? 1.1 : reachD)) { this.go(pd, tx, tz, V && Math.abs(V.speed) > 1 ? 5.6 : pd.look.old ? 2.6 : 4.7, dt); pd.an.play(pd.v > 2.9 ? 'run' : 'walk', 0.15); }
    else { pd.h2 = faceTo(pd.x, pd.z, P.x, P.z); if (V) pd.an.play('angry', 0.2); else { pd.hitT -= dt; if (pd.hitT <= 0) { pd.hitT = rnd(0.85, 1.5); pd.imp = 0.19; pd.an.name = ''; pd.an.play('punch', 0.08); this.api.sound()?.at('savur', pd.x, pd.z, { vol: 0.6 }); } else if (pd.an.name !== 'punch' || pd.an.t > 0.9) pd.an.play('guard', 0.12); } }
    if (pd.say <= 0 && Math.random() < dt * 0.55) this.swear(pd, V ? 'car' : 'fight', 1.9);
  }
  // kavga bitince sürücü arabasına döner
  updateHome(pd, dt) {
    const v = pd.home; pd.v = 0; pd.ht -= dt; if (!v || v.player || v.gone) { pd.home = null; if (v?.player) this.anger(pd, 'steal', 2, 14); else this.toWalk(pd); return; }
    const [fx, fz] = v.fwd(), tx = v.x + fz * (v.T.W / 2 + 0.5), tz = v.z - fx * (v.T.W / 2 + 0.5); if (Math.hypot(tx - pd.x, tz - pd.z) < 0.7 || pd.ht <= 0) { v.out = null; v.crashT = 0.4; this.api.sound()?.at('door_c', v.x, v.z, { vol: 0.6 }); this.drop(pd); return; }
    this.go(pd, tx, tz, 2.6, dt); pd.an.play('walk', 0.2);
  }
  // çarpılan arabanın sürücüsü iner
  driverOut(v) {
    const [fx, fz] = v.fwd(), o = v.T.W / 2 + 0.75, x = v.x + fz * o, z = v.z - fx * o; if (v.out || v.type === 'bus' || !this.free(x, z, 0.1) && this.w.insideBuilding(x, z)) return null;
    const pd = this.person(v.type === 'police' ? 'cop' : Math.random() < 0.78 ? 'man' : 'woman', x, z, v.heading, 'angry'); pd.home = v; v.out = pd; pd.mad = 2; pd.brave = true; this.fight(pd, 8); this.swear(pd, 'crash', 2.6); this.api.sound()?.at('door_o', v.x, v.z, { vol: 0.6 }); return pd;
  }
  leaveSpot(pd) { const s = pd.spot; if (!s) return; s.m = s.m.filter((q) => q !== pd); pd.spot = null; pd.look.a[2] &= ~F.glass; }
  scare(x, z, R, scream = true) {
    let n = 0; for (const pd of this.list) { const d = Math.hypot(pd.x - x, pd.z - z); if (d > R || pd.knock > 0 || pd.mode === 'free' || pd.cop || pd.mode === 'fight' || pd.mode === 'home') continue; if (Math.random() < 0.18 && d > 4) { pd.cower = rnd(1.5, 3); pd.an.play('cower', 0.15); } else this.run(pd, x, z, rnd(2, 4.5), true); if (scream && n < 2 && Math.random() < 0.6) { this.speak(pd, pick(L.scare), 1.4, 1); n++; } }
    for (const a of this.animals) if (Math.hypot(a.x - x, a.z - z) < R + 8) this.bolt(a, x, z);
  }
  honk(x, z, fx, fz) {
    let said = 0; for (const pd of this.list) {
      const dx = pd.x - x, dz = pd.z - z, d = Math.hypot(dx, dz); if (d > 20 || pd.knock > 0 || pd.mode === 'free' || pd.mode === 'duty' || pd.mode === 'fight' || pd.mode === 'home') continue; const ah = dx * fx + dz * fz, sd = -dx * fz + dz * fx;
      if (ah > 0 && ah < 16 && Math.abs(sd) < 2.6) { pd.mode === 'spot' ? this.run(pd, x, z, 1.5) : this.run(pd, pd.x - (sd < 0 ? fz : -fz), pd.z - (sd < 0 ? -fx : fx), 0.9); pd.flee = 0.9; }
      else if (d < 13 && Math.random() < 0.45) { pd.react = 2; pd.h2 = faceTo(pd.x, pd.z, x, z); if (pd.mode !== 'spot' || !/sit|tea/.test(pd.an.name)) pd.an.play(Math.random() < 0.7 ? 'angry' : 'idle', 0.2); }
      else continue; if (said) continue; pd.honks = (pd.honks || 0) + 1; if (pd.honks > 2 && pd.mode !== 'free') { said = 1; pd.honks = 0; this.anger(pd, 'honk', 2, 8); } else if (Math.random() < 0.75) { said = 1; this.swear(pd, 'honk', 1.9, 0.9); }
    }
    for (const a of this.animals) if (Math.hypot(a.x - x, a.z - z) < 14) this.bolt(a, x, z);
  }
  eject(x, z, cx, cz, text, kind) {
    const pd = this.person(kind || (Math.random() < 0.7 ? 'man' : 'woman'), x, z, faceTo(x, z, cx, cz), 'angry'); if (text && Math.random() < 0.5) this.speak(pd, text, 2.2, 1, 1); else this.swear(pd, 'steal', 2.4);
    if (pd.brave && !pd.cop) { pd.mad = 3; this.fight(pd, 14); } else { pd.mode = 'idle'; pd.hold = 3.5; } return pd;
  }

  // ---------- sahneler ----------
  layout(c) {
    const w = this.w, o = { c, t: c.t, x: c.x, z: c.z, m: [], props: [], solid: [], T: rnd(1, 4), who: 0 }, seed = c.s; let k = 0; const R = () => hash(Math.floor(seed * 1e6) + 977 * ++k);
    const P = (kind, x, z, h, clip, add = 0, not = 0) => { const pd = this.person(kind, x, z, h, clip, { seed: R(), add, not }); pd.spot = o; pd.base = { x, z, h, clip }; o.m.push(pd); return pd; };
    const adult = () => (R() < 0.55 ? 'man' : 'woman'), prop = (kk, x, z, h, r) => { o.props.push({ k: kk, x, y: w.ground(x, z), z, h }); if (r) o.solid.push([x, z, r]); };
    const ring = (n, x, z, r, kinds, clips) => { const a0 = R() * TAU; let c2 = 0; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + (R() - 0.5) * 0.4, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!this.free(px, pz)) continue; const kind = kinds(); P(kind, px, pz, faceTo(px, pz, x, z), clips[c2++ % clips.length], R() < 0.2 ? F.bag : 0); } return c2; };
    if (c.poi && c.t !== 'market') {
      const wl = this.api.wallOf(c.poi); if (!wl) return null; let nx = -wl.uz, nz = wl.ux; if (pip(wl.ax + wl.ux * wl.L / 2 + nx * 0.4, wl.az + wl.uz * wl.L / 2 + nz * 0.4, wl.b.p)) { nx = -nx; nz = -nz; } const t = clamp(wl.t, Math.min(1.5, wl.L / 2), Math.max(wl.L - 1.5, wl.L / 2)), qx = wl.ax + wl.ux * t, qz = wl.az + wl.uz * t, at = (d, s) => [qx + nx * d + wl.ux * s, qz + nz * d + wl.uz * s], hWall = Math.atan2(nx, nz), g0 = w.ground(...at(1.5, 0));
      if (wl.b.base + 3.4 < g0) return null;
      if (c.t === 'tea') {
        for (let j = 0, n = 1 + (R() < 0.45 && wl.L > 6 ? 1 : 0); j < n; j++) {
          const [x, z] = at(1.75, (j - (n - 1) / 2) * 2.7); if (!this.free(x, z, 1.05) || Math.abs(w.ground(x + 0.8, z) - w.ground(x - 0.8, z)) > 0.4 || Math.abs(w.ground(x, z + 0.8) - w.ground(x, z - 0.8)) > 0.4) continue;
          prop('table', x, z, hWall, 0.62); const seats = 2 + Math.floor(R() * 3), old = R() < 0.6;
          for (let i = 0; i < 4; i++) { const a = hWall + i * Math.PI / 2, sx = x + Math.sin(a) * 0.78, sz = z + Math.cos(a) * 0.78; prop('stool', sx, sz, a, 0.2); if (i < seats) P(old ? 'elder' : R() < 0.7 ? 'man' : 'woman', sx, sz, faceTo(sx, sz, x, z), i % 2 ? 'sitTalk' : 'tea', i % 2 ? 0 : F.glass, F.skirt | F.coat | F.cane | F.bag); }
        }
      } else if (c.t === 'queue') { const n = 2 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const [x, z] = at(0.75 + i * 0.85, (R() - 0.5) * 0.25); if (!this.free(x, z)) break; P(adult(), x, z, hWall, i ? pick(['idle', 'text', 'behind', 'listen']) : 'text', i % 2 ? 0 : F.phone); } }
      else if (c.t === 'elders') { const [x, z] = at(2.6, (R() - 0.5) * 4), n = 2 + Math.floor(R() * 3); if (R() < 0.5 && this.free(x, z, 0.9)) { prop('bench', x, z, hWall + Math.PI, 0.7); for (const s of [-0.42, 0.42]) { const bx = x + wl.ux * s + nx * 0.02, bz = z + wl.uz * s + nz * 0.02; P('elder', bx, bz, hWall + Math.PI, s < 0 ? 'sit' : 'sitTalk', 0, F.coat); } } else ring(n, x, z, 0.8, () => 'elder', ['talk', 'behind', 'listen']); }
      else if (c.t === 'kids') { for (let g = 0; g < 2; g++) { const [x, z] = at(3 + g * 1.5, (g - 0.5) * 6); ring(3 + Math.floor(R() * 2), x, z, 0.75, () => (R() < 0.5 ? 'boy' : 'girl'), ['talk', 'laugh', 'listen', 'idle']); } for (const p of o.m) if (R() < 0.6) p.look.a[2] |= F.pack; }
      else if (c.t === 'drivers') ring(3, ...at(2.2, 0), 0.8, () => (R() < 0.8 ? 'man' : 'elder'), ['talk', 'listen', 'laugh']);
      else if (c.t === 'crowd') { for (let g = 0; g < 4; g++) ring(2 + Math.floor(R() * 2), ...at(3.5 + (g & 1) * 3, (g - 1.5) * 4), 0.7, adult, ['talk', 'listen', 'call', 'idle']); }
      else { // dükkân önü
        const q = R(); if (q < 0.5) ring(2 + (R() < 0.4 ? 1 : 0), ...at(1.9, (R() - 0.5) * 2.5), 0.66, () => (R() < 0.3 ? 'granny' : adult()), ['talk', 'listen', 'laugh']); else { const [x, z] = at(0.75, (R() < 0.5 ? -1 : 1) * 1.7); if (this.free(x, z, 0.3)) P(adult(), x, z, hWall + Math.PI, q < 0.75 ? 'call' : 'text', F.phone); }
        if (R() < 0.35) { const [x, z] = at(0.9, (R() < 0.5 ? -1 : 1) * 2.6); if (this.free(x, z, 0.3)) P('man', x, z, hWall + Math.PI, 'behind', F.apron, F.coat); }
      }
    } else if (c.t === 'street') { // kaldırımda sohbet, telefon, dolmuş bekleyenler, bankta oturanlar
      const p = c.rd.p, i = c.i, l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1, ux = (p[i + 2] - p[i]) / l, uz = (p[i + 3] - p[i + 1]) / l, sd = R() < 0.5 ? 1 : -1, off = c.rd.w / 2, at = (d, s) => [c.x - uz * sd * (off + d) + ux * s, c.z + ux * sd * (off + d) + uz * s], q = R(), road = Math.atan2(-uz * sd, ux * sd); // road: yola bakan yön
      if (q < 0.45) ring(2 + (R() < 0.35 ? 1 : 0), ...at(2.3, 0), 0.66, () => (R() < 0.2 ? 'elder' : R() < 0.2 ? 'granny' : adult()), ['talk', 'listen', 'laugh']);
      else if (q < 0.62) { const [x, z] = at(1.7, 0); if (this.free(x, z)) P(adult(), x, z, road + (R() - 0.5), R() < 0.5 ? 'call' : 'text', F.phone); }
      else if (q < 0.82 && c.rd.w >= 7) { const n = 2 + Math.floor(R() * 3); for (let j = 0; j < n; j++) { const [x, z] = at(1.0 + R() * 0.5, (j - n / 2) * 0.95); if (this.free(x, z)) P(R() < 0.25 ? 'granny' : adult(), x, z, road + (R() - 0.5) * 0.7, pick(['idle', 'behind', 'text', 'idle']), R() < 0.4 ? F.bag : 0); } for (const m of o.m) if (m.an.name === 'text') m.look.a[2] |= F.phone; }
      else { const [x, z] = at(2.5, 0); if (!this.free(x, z, 0.9)) return null; prop('bench', x, z, road, 0.7); for (const s of [-0.42, 0.42]) if (s < 0 || R() < 0.7) P(R() < 0.55 ? 'elder' : adult(), x + ux * s, z + uz * s, road, s < 0 ? 'sit' : 'sitTalk', 0, F.coat | F.skirt); }
      if (o.m.length) { o.x = o.m[0].x; o.z = o.m[0].z; }
    } else if (c.t === 'market') {
      for (let i = 0; i < 4; i++) { const x = c.x + (i - 1.5) * 3.4, z = c.z + (i & 1) * 0.4; if (!this.free(x, z, 1.4)) continue; prop('stall', x, z, 0, 1.15); P('vendor', x, z + 1.0, 0, 'shout', F.apron); for (let j = 0; j < 2; j++) { const px = x + (j - 0.5) * 1.1, pz = z - 1.25; if (this.free(px, pz)) P(R() < 0.4 ? 'granny' : 'woman', px, pz, Math.PI, j ? 'talk' : 'idle', F.bag); } }
    } else if (c.t === 'metro') {
      const e = c.e, [ox, oz] = e.out, sx = -oz, sz = ox; let ok = false; for (const s of [3.6, -3.6, 5, -5]) { const x = e.x + ox * 3.2 + sx * s, z = e.z + oz * 3.2 + sz * s; if (!this.free(x, z, 1.1)) continue; const h = Math.atan2(ox, oz), vx = x - ox * 0.85, vz = z - oz * 0.85; prop('cart', x, z, h, 0.85); P('vendor', vx, vz, faceTo(vx, vz, x, z), 'shout', F.apron); o.vendor = o.m[0]; o.m[0].vendor = 'simit'; const cx = x + ox * 1.1 + sx * 0.3, cz = z + oz * 1.1 + sz * 0.3; if (this.free(cx, cz)) P(adult(), cx, cz, faceTo(cx, cz, x, z), 'idle', F.bag); ok = true; break; }
      const x = e.x + ox * 5.5 - sx * 2.4, z = e.z + oz * 5.5 - sz * 2.4; if (this.free(x, z)) ring(2 + Math.floor(R() * 2), x, z, 0.7, adult, ['call', 'text', 'idle']); for (const p of o.m) if (/call|text/.test(p.an.name)) p.look.a[2] |= F.phone; if (!ok && !o.m.length) return null;
    } else if (c.t === 'ball') {
      if (!pip(c.x, c.z, c.area.p) || !this.free(c.x, c.z, 3) || Math.abs(w.ground(c.x + 4, c.z) - w.ground(c.x - 4, c.z)) > 1.3) return null; const n = 3 + Math.floor(R() * 3), a0 = R() * TAU;
      for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU, x = c.x + Math.cos(a) * 3.6, z = c.z + Math.sin(a) * 3.6; if (this.free(x, z)) P(R() < 0.75 ? 'boy' : 'girl', x, z, faceTo(x, z, c.x, c.z), 'idle'); }
      if (o.m.length < 2) { for (const p of o.m) this.drop(p); return null; } const p = o.m[0]; o.ball = { x: p.x, z: p.z, y: 0, a: 0, from: 0, to: 1, t: 0, T: 1, sx: p.x, sz: p.z, ex: o.m[1].x, ez: o.m[1].z, arc: 0.6 };
    } else { // park
      if (!pip(c.x, c.z, c.area.p) || !this.free(c.x, c.z, 1)) return null; const h = R() * TAU, x = c.x, z = c.z; prop('bench', x, z, h, 0.7); const ux = Math.cos(h), uz = -Math.sin(h), K = R() < 0.5 ? ['elder', 'granny'] : ['man', 'woman'];
      for (const s of [-0.42, 0.42]) if (R() < 0.85) P(K[s < 0 ? 0 : 1], x + ux * s, z + uz * s, h, s < 0 ? 'sit' : 'sitTalk', 0, F.coat | F.skirt); const fx = -Math.sin(h), fz = -Math.cos(h); if (R() < 0.6 && this.free(x + fx * 4, z + fz * 4)) ring(2 + Math.floor(R() * 2), x + fx * 4, z + fz * 4, 0.75, adult, ['talk', 'listen', 'laugh']);
    }
    return o.m.length ? o : null;
  }
  closeSpot(s) { for (const p of s.m) this.drop(p); this.spots.splice(this.spots.indexOf(s), 1); s.c.on = false; this.dirty = true; }
  streamSpots(px, pz, fill) {
    const h = this.api.hour(), R = this.R;
    if (!this.metroDone) { const E = this.api.ents(); if (E && E.length && E.every((e) => e.out)) { this.metroDone = true; for (const e of E) this.put({ t: 'metro', x: e.x, z: e.z, e }); } }
    for (const s of [...this.spots]) { const d = Math.hypot(s.x - px, s.z - pz), H = HOURS[s.t]; if (d > R + 45 || !s.m.length || ((h < H[0] || h >= H[1]) && d > 30 && !this.api.visible(s.x, this.w.ground(s.x, s.z) + 1, s.z, 4))) this.closeSpot(s); }
    const near = []; for (let gz = Math.floor((pz - R) / 100); gz <= Math.floor((pz + R) / 100); gz++) for (let gx = Math.floor((px - R) / 100); gx <= Math.floor((px + R) / 100); gx++) for (const c of this.cand.get(gx + ',' + gz) || []) { if (c.on || c.bad > this.frame) continue; const H = HOURS[c.t], d = Math.hypot(c.x - px, c.z - pz); if (d < R && h >= H[0] && h < H[1]) near.push([d * (c.t === 'metro' ? 0.4 : c.t === 'tea' ? 0.7 : c.t === 'street' ? 1.3 : 1), c, d]); }
    near.sort((a, b) => a[0] - b[0]); let made = 0;
    for (const [, c, d] of near) {
      if (this.list.length >= this.cap * 0.72 || made >= (fill ? 12 : 1)) break; if (!fill && d < 70 && this.api.visible(c.x, this.w.ground(c.x, c.z) + 1, c.z, 5)) continue; if (this.spots.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 7)) { c.bad = this.frame + 900; continue; }
      const s = this.layout(c); if (!s) { c.bad = this.frame + 4000; continue; } c.on = true; this.spots.push(s); made++; this.dirty = true;
    }
  }
  updateSpot(s, dt, d) {
    s.T -= dt; const M = s.m; if (!M.length) return;
    if (s.ball && M.length > 1) { // top oynayan çocuklar
      const b = s.ball; b.t += dt; const k = Math.min(1, b.t / b.T); b.x = b.sx + (b.ex - b.sx) * k; b.z = b.sz + (b.ez - b.sz) * k; b.y = this.w.ground(b.x, b.z) + 0.12 + Math.sin(k * Math.PI) * b.arc; if (k < 1) b.a += dt * 9;
      const to = M[b.to % M.length]; if (!to.react && to.mode === 'spot') { const dx = b.ex - to.x, dz = b.ez - to.z, l = Math.hypot(dx, dz); if (l > 0.45) { to.x += dx / l * 3 * dt; to.z += dz / l * 3 * dt; to.h2 = Math.atan2(-dx, -dz); to.v = 3; to.an.play('run', 0.15); } else { to.v = 0; to.h2 = faceTo(to.x, to.z, s.x, s.z); if (to.an.name === 'run') to.an.play('idle', 0.2); } }
      for (const p of M) if (p !== to && !p.react && p.mode === 'spot') { p.v = 0; p.h2 = faceTo(p.x, p.z, b.x, b.z); if (p.an.name === 'run' || (p.an.name === 'kick' && p.an.t > 0.9)) p.an.play('idle', 0.2); }
      if (k >= 1 && b.t > b.T + 0.35) { const a = M.indexOf(to); let n = Math.floor(Math.random() * M.length); if (n === a) n = (n + 1) % M.length; const q = M[n]; b.from = a; b.to = n; b.t = 0; b.sx = b.x; b.sz = b.z; const bx = q.base || q; b.ex = bx.x + rnd(-1, 1); b.ez = bx.z + rnd(-1, 1); if (!this.free(b.ex, b.ez)) { b.ex = q.x; b.ez = q.z; } b.arc = Math.random() < 0.3 ? rnd(1, 2) : rnd(0.1, 0.5); b.T = Math.max(0.45, Math.hypot(b.ex - b.sx, b.ez - b.sz) / 8); if (to.mode === 'spot') { to.an.play('kick', 0.08); to.h2 = faceTo(to.x, to.z, b.ex, b.ez); } if (d < 45) this.api.sound()?.at('ball', b.x, b.z, { vol: 0.5 }); }
    } else if (s.T <= 0) { // konuşma sırası değişir
      s.T = rnd(2.8, 6.5); const talk = M.filter((p) => !p.react && p.base && !/shout|call|text/.test(p.base.clip)); if (talk.length > 1) { s.who = (s.who + 1 + Math.floor(Math.random() * (talk.length - 1))) % talk.length; talk.forEach((p, i) => { const sit = /sit|tea/.test(p.base.clip); p.an.play(sit ? (i === s.who ? 'sitTalk' : p.look.a[2] & F.glass ? 'tea' : 'sit') : i === s.who ? 'talk' : pick(['listen', 'idle', 'behind', 'laugh', 'listen']), 0.4); }); s.sp = talk[s.who]; } else s.sp = M[0];
    }
  }

  // ---------- konuşma ----------
  speak(pd, text, dur = 2.4, vol = 0.7, mad = 0) { if (pd.say > 0 && vol < 0.9) return; pd.say = dur + 0.6; const d = Math.hypot(pd.x - this.api.player.x, pd.z - this.api.player.z); if (d < 30) this.api.sound()?.voice(text, pd, vol); if (d < (mad ? 22 : 16)) this.api.bubble(pd, text, dur, mad); }
  ambient(dt, px, pz) {
    this.chatT -= dt; if (this.chatT > 0) return; this.chatT = rnd(2.6, 5.5); const near = this.list.filter((p) => p.say <= 0 && p.knock <= 0 && !p.cop && !p.mad && (p.mode === 'walk' || p.mode === 'spot' || p.mode === 'idle') && Math.hypot(p.x - px, p.z - pz) < 14);
    const v = this.spots.filter((s) => (s.vendor || s.t === 'market') && s.m.length && Math.hypot(s.x - px, s.z - pz) < 38); if (v.length && Math.random() < 0.4) { const s = pick(v), p = s.vendor && s.m.includes(s.vendor) ? s.vendor : s.m.find((q) => q.look.a[2] & F.apron); if (p && p.say <= 0) { p.an.t = 0.05; return this.speak(p, pick(s.vendor ? L.simit : L.market), 2, 1); } }
    if (!near.length) return; const p = pick(near), t = p.spot?.t; if (p.spot && p.spot.sp && p.spot.sp !== p && !p.call && !/call/.test(p.an.name)) return this.line(p.spot.sp, p.spot.t); if (p.mode === 'walk' && !p.call && !p.lead && !this.list.some((q) => q.lead === p)) return; this.line(p, t);
  }
  line(p, t) { if (p.say > 0) return; const set = p.call || /all/.test(p.an.name) ? L.phone : t === 'ball' || p.look.kid ? L.kid : t === 'tea' ? L.tea : t === 'queue' ? L.queue : t === 'elders' ? L.elder : t === 'market' ? L.market : L.chat; this.speak(p, pick(set), 2.8, 0.55); }
  nearest(px, pz, R = 2.6) { let b = null, bd = R; for (const p of this.list) { if (p.knock > 0 || p.mode === 'free' || p.mode === 'duty' || p.mode === 'fight' || p.mode === 'home') continue; const d = Math.hypot(p.x - px, p.z - pz); if (d < bd) { bd = d; b = p; } } return b; }
  // oyuncu konuşmak istedi
  talk(pd) {
    const P = this.api.player, info = this.api.info(); pd.react = 5; pd.h2 = faceTo(pd.x, pd.z, P.x, P.z); pd.hold = Math.max(pd.hold || 0, 5); pd.say = 0; const n = pd.talkN = (pd.talkN || 0) + 1; let t;
    const sit = /sit|tea/.test(pd.an.name);
    if (pd.vendor === 'simit') { if (P.money >= 15) { P.money -= 15; P.boost = 60; t = pick(['Buyur, çıtır çıtır. On beş lira.', 'Al bakalım sıcak simidi, afiyet olsun!']); this.api.sound()?.ui('coin'); this.api.toast('Simit −₺15\n1 dakika daha hızlı koşarsın', 2); } else t = 'Paran yetmiyor ama… al hadi, benden olsun.'; }
    else if (pd.cop) t = pick(COPL);
    else if (pd.mad > 0 || (n > 5 && !pd.look.kid)) { pd.hold = 0; pd.talkN = 3; return this.anger(pd, 'talk', 1, 8); }
    else if (pd.look.kid) t = pick(L.kidHello);
    else if (n === 1 && Math.random() < 0.35) t = pick(L.hello);
    else if (n >= 4) t = pick(L.bye);
    else { const o = []; if (info.giver) o.push(`${info.giver.n} seni arıyordu, ${info.giver.d} ${info.giver.dir}.`); if (info.metro) o.push(`Metro mu? ${info.metro.n} durağı ${info.metro.d} ${info.metro.dir}.`); if (info.hood) o.push(`Burası ${info.hood}, bizim mahalle.`); if (info.night) o.push(pick(L.night)); if (info.cloudy) o.push('Hava kapandı, çamaşırları toplasam iyi olacak.'); o.push(pick(pd.look.old ? L.elder : L.chat)); t = o[(n + Math.floor(pd.seed * 10)) % o.length]; }
    if (!sit) pd.an.play(n === 1 ? 'wave' : 'talk', 0.2); this.speak(pd, t, 3.4, 1); return t;
  }

  // ---------- kedi / köpek ----------
  bolt(a, x, z) { const l = Math.hypot(a.x - x, a.z - z) || 1; a.tx = a.x + (a.x - x) / l * rnd(12, 20) + rnd(-4, 4); a.tz = a.z + (a.z - z) / l * rnd(12, 20) + rnd(-4, 4); a.st = 'run'; a.T = 5; }
  updateAnimals(dt, px, pz) {
    const w = this.w, max = this.Q.shadows ? 9 : 5;
    if (this.animals.length < max && Math.random() < dt * 1.5) { for (let k = 0; k < 6; k++) { const a = Math.random() * TAU, d = rnd(14, 70), x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d; if (!this.free(x, z, 0.4) || (d < 45 && this.api.visible(x, w.ground(x, z) + 0.4, z, 1))) continue; const cat = Math.random() < 0.6, look = makeAnimal(Math.random(), cat); this.animals.push({ x, z, y: w.ground(x, z), h: Math.random() * TAU, look, an: new Anim(this.zoo.clips, pick(['sit', 'stand', 'sleep'])), st: 'rest', T: rnd(3, 12), v: 0, cat, n: k, rowA: 0, rowB: 0, w: 0, tx: x, tz: z }); break; } }
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i], d = Math.hypot(a.x - px, a.z - pz); if (d > 95) { this.animals.splice(i, 1); continue; } a.T -= dt; const P = this.api.player;
      if (a.cat && a.st !== 'run' && d < (P.speed > 4 || P.vehicle ? 5 : 1.6)) { this.bolt(a, px, pz); if (Math.random() < 0.6) this.api.sound()?.at('meow', a.x, a.z, { vol: 0.5 }); }
      if (a.st === 'rest' && a.T <= 0) { if (!a.cat && !P.vehicle && d < 14 && Math.random() < 0.5) { a.st = 'follow'; a.T = rnd(8, 18); } else { const q = Math.random() * TAU, l = rnd(4, 13); a.tx = a.x + Math.cos(q) * l; a.tz = a.z + Math.sin(q) * l; a.st = 'walk'; a.T = 14; } if (Math.random() < 0.3 && d < 40) this.api.sound()?.at(a.cat ? 'meow' : 'bark', a.x, a.z, { vol: a.cat ? 0.35 : 0.6 }); }
      let v = 0; if (a.st === 'follow') { a.tx = px; a.tz = pz; if (a.T <= 0 || d > 25) { a.st = 'rest'; a.T = rnd(3, 9); a.an.play('sit'); } else v = d > 6 ? 4.5 : d > 2.4 ? 1.7 : 0; } else if (a.st === 'walk') v = a.cat ? 0.9 : 1.2; else if (a.st === 'run') v = a.cat ? 6 : 5.2;
      const dx = a.tx - a.x, dz = a.tz - a.z, l = Math.hypot(dx, dz);
      if (v > 0 && (l < 0.4 || a.T <= 0) && a.st !== 'follow') { a.st = 'rest'; a.T = rnd(4, 16); v = 0; a.an.play(Math.random() < 0.45 ? 'sit' : Math.random() < 0.5 ? 'stand' : 'sleep', 0.5); }
      if (v > 0) { const nx = a.x + dx / l * v * dt, nz = a.z + dz / l * v * dt; if (w.insideBuilding(nx + dx / l * 0.3, nz + dz / l * 0.3)) { a.st = 'rest'; a.T = rnd(1, 4); a.an.play('stand'); } else { a.x = nx; a.z = nz; a.h += angDiff(a.h, Math.atan2(-dx, -dz)) * Math.min(1, dt * 7); a.y += (w.ground(a.x, a.z, a.y + 1) - a.y) * Math.min(1, dt * 14); a.an.play(v > 3 ? 'run' : 'walk', 0.2); } } else if (a.st === 'follow') a.an.play('stand');
      a.an.step(dt, v > 3 ? v * 2.2 / a.look.sy : v * 5.5 / a.look.sy); a.rowA = a.an.rowA; a.rowB = a.an.rowB; a.w = a.an.w;
    }
  }

  // ---------- kare ----------
  get cap() { const h = this.api.hour(), k = h < 5 ? 0.3 : h < 7 ? 0.5 : h < 9 ? 0.85 : h < 21.5 ? 1 : h < 23 ? 0.75 : 0.5; return Math.max(6, Math.round(this.Q.peds * k)); }
  // yeni bir yere varınca sokak dolu olsun
  fill(px, pz) {
    for (const s of [...this.spots]) if (Math.hypot(s.x - px, s.z - pz) > this.R + 20) this.closeSpot(s); for (const p of [...this.list]) if (Math.hypot(p.x - px, p.z - pz) > this.R + 20) { if (p.spot) this.leaveSpot(p); this.drop(p); } this.animals = this.animals.filter((a) => Math.hypot(a.x - px, a.z - pz) < 95);
    this.streamSpots(px, pz, true); for (let i = 0; i < this.cap * 2 && this.list.length < this.cap; i++) this.spawn(px, pz, true); if (this.dirty) { this.dirty = false; this.props.rebuild(this.spots); }
  }
  update(dt, px, pz) {
    const w = this.w, P = this.api.player, S = this.api.sound(); this.frame++;
    this.spotT -= dt; if (this.spotT <= 0) { this.spotT = 0.6; this.streamSpots(px, pz, false); } this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 0.2; if (this.list.length < this.cap) this.spawn(px, pz); }
    if (this.dirty) { this.dirty = false; this.props.rebuild(this.spots); }
    for (const s of this.spots) { const d = Math.hypot(s.x - px, s.z - pz); if (d < 90) this.updateSpot(s, dt, d); } this.props.balls(this.spots); if (!P.vehicle || Math.abs(P.vehicle.speed) < 6) this.ambient(dt, px, pz); this.updateAnimals(dt, px, pz);
    for (let k = this.list.length - 1; k >= 0; k--) {
      const pd = this.list[k], d = Math.hypot(pd.x - px, pd.z - pz); if (pd.say > 0) pd.say -= dt; if (pd.mad > 0 && pd.mode !== 'fight' && (pd.madT -= dt) <= 0) pd.mad = 0;
      if (d > this.R + 45 && !pd.spot) { this.drop(pd); continue; }
      const every = d < 25 ? 1 : d < 70 ? 4 : 10, tick = (this.frame + pd.n) % every === 0;
      if (pd.knock > 0) { // araba çarptı
        if (pd.spot) this.leaveSpot(pd); pd.lead = null; pd.knock -= dt; pd.vy -= 9.81 * dt; const g = w.ground(pd.x, pd.z, pd.y + 1); pd.y = Math.max(g, pd.y + pd.vy * dt); const nx = pd.x + pd.kx * dt, nz = pd.z + pd.kz * dt; if (w.insideBuilding(nx, nz)) pd.kx = pd.kz = 0; else { pd.x = nx; pd.z = nz; } const f = Math.pow(0.1, dt); pd.kx *= f; pd.kz *= f;
        pd.tilt = -Math.PI / 2 * Math.min(1, ((pd.k0 || 3.5) - pd.knock) * 3, Math.max(0, pd.knock) * 2.2); pd.an.play('yerde', 0.22); pd.an.step(dt, 0); if (pd.knock <= 0) { pd.tilt = 0; if (pd.mode !== 'duty') { pd.mode = 'idle'; pd.hold = 2.4; pd.h2 = faceTo(pd.x, pd.z, px, pz); pd.an.play('angry', 0.3); if (d < 40) this.anger(pd, pd.kw || 'hit', pd.brave ? 2 : 1, 12); } }
        pd.rowA = pd.an.rowA; pd.rowB = pd.an.rowB; pd.w = pd.an.w; continue;
      }
      let rate = 0; pd.v = pd.spot && pd.spot.ball ? pd.v : 0;
      if (pd.mode === 'duty') { this.api.duty(pd, dt, d); if (pd.gone) continue; this.apart(pd); }
      else if (pd.mode === 'fight') { this.updateFight(pd, dt, d); this.apart(pd); }
      else if (pd.mode === 'home') { this.updateHome(pd, dt); if (pd.gone) continue; }
      else if (pd.cower > 0) { pd.cower -= dt; if (pd.cower <= 0) { if (pd.spot) pd.an.play(pd.base.clip); else if (pd.mode === 'walk') pd.an.play('walk'); } }
      else if (pd.mode === 'free') {
        pd.flee -= dt; let nx = pd.x + pd.dx * pd.speed * dt, nz = pd.z + pd.dz * pd.speed * dt; if (tick && w.insideBuilding(nx + pd.dx * 0.4, nz + pd.dz * 0.4)) { const s = Math.random() < 0.5 ? 1 : -1, t = pd.dx; pd.dx = -pd.dz * s; pd.dz = t * s; nx = pd.x; nz = pd.z; } pd.x = nx; pd.z = nz; pd.v = pd.speed; pd.h2 = Math.atan2(-pd.dx, -pd.dz); if (pd.flee <= 0) { if (pd.cuss && d < 32) { pd.cuss = 0; pd.mode = 'idle'; pd.hold = 2.2; pd.v = 0; pd.h2 = faceTo(pd.x, pd.z, px, pz); pd.an.play('angry', 0.2); this.swear(pd, 'near', 2); } else this.toWalk(pd); }
      } else if (pd.mode === 'walk') {
        const ld = pd.lead; if (ld && (ld.gone || ld.mode !== 'walk')) pd.lead = null;
        if (pd.react > 0 || pd.hold > 0) { /* durup bakıyor */ }
        else if (pd.wait > 0) { pd.wait -= dt; pd.an.play(pd.call ? 'call' : 'idle', 0.3); }
        else {
          if (pd.lead) { pd.r = ld.r; pd.i = ld.i; pd.t = ld.t; pd.dir = ld.dir; pd.side0 = ld.side0 + pd.lat; pd.side = ld.side + pd.lat; if (ld.wait > 0) pd.wait = ld.wait; }
          else { this.advance(pd, pd.speed * dt); pd.side += (pd.side0 - pd.side) * Math.min(1, dt * 0.8); if (Math.random() < dt / 90) pd.wait = rnd(2, 6); }
          // oyuncuya çarpmamak için yana kay
          let dodge = 0; if (!P.vehicle && d < 2.6) { const fx = -Math.sin(pd.h), fz = -Math.cos(pd.h), ah = (px - pd.x) * fx + (pz - pd.z) * fz, sd = -(px - pd.x) * fz + (pz - pd.z) * fx; if (ah > 0 && Math.abs(sd) < 0.75) dodge = sd > 0 ? -0.8 : 0.8; } pd.dg = (pd.dg || 0) + (dodge - (pd.dg || 0)) * Math.min(1, dt * 4);
          const [tx, tz, th] = this.target(pd); if (tick && w.insideBuilding(tx, tz)) pd.side *= 0.72; const gx = tx + Math.cos(th) * pd.dg, gz = tz - Math.sin(th) * pd.dg, ex = gx - pd.x, ez = gz - pd.z, l = Math.hypot(ex, ez), mv = l > 9 ? l : Math.min(l, Math.max(pd.speed * 1.7 * dt, l * dt * 3)); if (l > 1e-4) { pd.x += ex / l * mv; pd.z += ez / l * mv; } pd.v = l > 9 ? 0 : Math.min(mv / Math.max(dt, 1e-3), pd.speed * 1.7); pd.h2 = l > 0.12 ? Math.atan2(-ex, -ez) : th;
          pd.an.play(pd.v < 0.15 ? 'idle' : pd.v > 2.9 ? 'run' : pd.call ? 'walkCall' : 'walk', 0.25);
        }
      }
      if (pd.react > 0) { pd.react -= dt; if (pd.react <= 0) { pd.react = 0; if (pd.spot) { pd.h2 = pd.base.h; pd.an.play(pd.base.clip, 0.4); } } else if (pd.an.name === 'wave' && pd.an.t > 0.92) pd.an.play('talk', 0.25); }
      if (pd.hold > 0) { pd.hold -= dt; if (pd.hold <= 0 && pd.mode === 'idle') this.toWalk(pd); }
      // oyuncu üstüne yürürse
      if (!P.vehicle && !P.under && !P.down && d < 0.62 && pd.mode !== 'free') { const l = d || 0.01, ov = 0.62 - d; P.x += (px - pd.x) / l * ov * 0.7; P.z += (pz - pd.z) / l * ov * 0.7; if (P.speed > 4 && !(pd.bump > 0) && pd.mode !== 'duty' && pd.mode !== 'fight') { pd.bump = 2.5; S?.at('bump', pd.x, pd.z, { vol: 0.5 }); if (pd.look.kid) this.speak(pd, pick(KIDS), 1.8, 1); else this.anger(pd, 'bump', 1, 10); } }
      if (pd.bump > 0) pd.bump -= dt;
      if (pd.h2 !== undefined) pd.h += angDiff(pd.h, pd.h2) * Math.min(1, dt * 7);
      if (tick || pd.mode === 'free' || pd.v > 2) { const g = w.ground(pd.x, pd.z, pd.y + 1); pd.y = Math.abs(g - pd.y) > 1.5 ? g : pd.y + (g - pd.y) * Math.min(1, every * dt * 16); }
      if (d < 130) {
        const L0 = pd.look, A = pd.an, run = A.name === 'run' || A.name === 'scared'; if (A.name === 'run' && A.cn !== (pd.v < 3.9 ? 'jog' : 'run')) A.swap(pd.v < 3.9 ? 'jog' : 'run');
        rate = TAU * pd.v / ((this.crowd.model.stride[L0.rig][A.cn] || 1.4) * L0.sy); const t0 = A.t; A.step(dt, rate); if (d < 34) this.senses(pd, dt, d, P); // adım boyu × adım sayısı = hız: ayak kaymaz
        if (d < 11 && pd.v > 0.4 && S && Math.floor(t0 * 2) !== Math.floor(A.t * 2)) S.step(pd.x, pd.z, run, 0.3 * (L0.kid ? 0.6 : 1)); pd.rowA = pd.an.rowA; pd.rowB = pd.an.rowB; pd.w = pd.an.w; }
    }
    // eşyaların içinden geçilmesin
    if (!P.vehicle) for (const s of this.spots) for (const [x, z, r] of s.solid) { const dx = P.x - x, dz = P.z - z, l = Math.hypot(dx, dz), m = r + 0.3; if (l < m && l > 1e-3) { P.x += dx / l * (m - l); P.z += dz / l * (m - l); } }
  }
  // bakış, göz teması, konuşan ağız ve yokuşa basma
  senses(pd, dt, d, P) {
    const T = this.frame / 60 + pd.look.ph * 40, near = !P.vehicle && !P.under && d < (P.wanted ? 14 : 5), want = near && pd.knock <= 0 && !/text|cower|tea/.test(pd.an.name) && (pd.say > 0 || pd.react > 0 || pd.mode === 'fight' || pd.cop || d < 1.8 || Math.sin(T * 0.55) > 0.1); let y = 0, p = 0;
    if (want) { const a = angDiff(pd.h, faceTo(pd.x, pd.z, P.x, P.z)); if (Math.abs(a) < 1.9) { y = clamp(a, -1.2, 1.2); p = clamp(Math.atan2(P.y + 1.62 - (pd.y + pd.look.tall * 0.93), Math.max(d, 0.7)), -0.35, 0.35); } }
    const k = 1 - Math.exp(-dt * 6.5), g = pd.gaze; g[0] += (y - g[0]) * k; g[1] += (p - g[1]) * k; pd.jaw = pd.say > 0 ? Math.abs(Math.sin(T * 13) * Math.sin(T * 5.1 + 1)) : /^(talk|call|walkCall|sitTalk|shout|laugh)$/.test(pd.an.name) ? Math.max(0, Math.sin(T * 1.1)) * Math.abs(Math.sin(T * 11.5)) * 0.8 : 0;
    if ((this.frame + pd.n) % 3 === 0 && (pd.v > 0 || !pd.gs)) { pd.gs = 1; const w = this.w, c = w.ground(pd.x, pd.z, pd.y + 1), q = pd.v > 0 ? 0.35 : 1; pd.gx += (clamp((w.ground(pd.x + 0.4, pd.z, pd.y + 1) - c) / 0.4, -0.3, 0.3) - pd.gx) * q; pd.gz += (clamp((w.ground(pd.x, pd.z + 0.4, pd.y + 1) - c) / 0.4, -0.3, 0.3) - pd.gz) * q; }
  }
  render(cam) { const c = this.crowd, z = this.zoo; c.begin(cam); for (const p of this.list) { p.mask = CARRY.has(p.an.name) ? 0 : F.bag | F.cane; c.draw(p); } c.end(); z.begin(cam); for (const a of this.animals) z.draw(a); z.end(); }
}
