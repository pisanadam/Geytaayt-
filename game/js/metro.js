// Metro: gerçek M4 güzergâhı ve durakları. Yer altı ayrı bir sahnedir (gerçek x/z, düz zemin):
// istasyonlar, tünel, kapıları açılan trenler, yolcular; sokakta girişler ve "M" direkleri.
import * as THREE from 'three';
import { clamp, lerp, angDiff } from './world.js';
import { makePerson, disposePerson, animate } from './people.js';
import { drawIcon } from './icons.js';

const PY = 1.05;            // peron yüksekliği
const TV = 5.2;             // ray ekseninin orta hatta uzaklığı
const PW = 3.6;             // ada peron yarı genişliği
const HL = 48;              // istasyon yarı uzunluğu
const CL = 18.6, NC = 3;    // vagon aralığı ve sayısı
const DOORS = [-6, 0, 6];
const VMAX = 23, ACC = 1.15;
const DWELL = 13;
const THEME = ['#2f7fc1', '#c1502f', '#2f9a62', '#b08a1e', '#8a4fc1', '#c12f62'];

// köşe renkli geometri biriktirici
class G3 {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  quad(a, b, c, d, n, col, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const f = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
    const P = [a, b, c, d], U = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const i of f ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { this.p.push(...P[i]); this.n.push(...n); const q = Array.isArray(col) ? col[i] : col; this.c.push(q.r, q.g, q.b); this.u.push(...U[i]); }
  }
  // eksen hizalı kutu; skip: çizilmeyecek yüzler ('+x','-y'…)
  box(x0, y0, z0, x1, y1, z1, col, skip = '') {
    const s = (k) => skip.includes(k);
    if (!s('+x')) this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], col);
    if (!s('-x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
    if (!s('+y')) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], col);
    if (!s('-y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col);
    if (!s('+z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
    if (!s('-z')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], col);
  }
  geo() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); return g;
  }
}
const C = (h) => new THREE.Color(h);
const mesh = (acc, mat) => { const g = acc.geo(); return g ? new THREE.Mesh(g, mat) : new THREE.Group(); };
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function fitText(g, t, x, y, maxW, px, weight = 800) { let f = px; do { g.font = `${weight} ${f}px system-ui, sans-serif`; f -= 2; } while (g.measureText(t).width > maxW && f > 10); g.fillText(t, x, y); }
const upTR = (s) => s.toLocaleUpperCase('tr');
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Metro {
  // api: { player, toast, fade(fn), travel(x,z,h,text), sfx(ad, ayar), announce(metin), train(yakınlık, hız, ivme, içinde mi, m/s), onMode() }
  constructor(world, scene, Q, api) {
    this.w = world; this.surface = scene; this.Q = Q; this.api = api; this.mode = null; this.k = -1; this.busy = false;
    this.st = (world.meta.metro?.st || []).map((s) => ({ ...s }));
    this.ok = this.st.length > 1; if (!this.ok) return;
    this.track();
    this.ents = [];
    this.st.forEach((s, k) => s.e.forEach(([x, z], i) => this.ents.push({ k, i, x, z, out: null, grp: null, set: false })));
    for (const e of this.ents) this.settle(e, false);
    this.entT = 0;
  }

  // ---------- hat ----------
  track() {
    const p = this.w.meta.metro.p, D = 4;
    // 4 m aralıkla yeniden örnekle
    let xs = [], zs = []; let acc = 0; xs.push(p[0]); zs.push(p[1]);
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], az = p[i - 1], L = Math.hypot(p[i] - ax, p[i + 1] - az); if (L < 1e-6) continue; let t = D - acc;
      while (t <= L) { xs.push(ax + (p[i] - ax) * t / L); zs.push(az + (p[i + 1] - az) * t / L); t += D; }
      acc = L - (t - D);
    }
    const smooth = (n, lock) => { for (let k = 0; k < n; k++) { const a = xs.slice(), b = zs.slice(); for (let i = 1; i < xs.length - 1; i++) { if (lock && lock[i]) continue; xs[i] = (a[i - 1] + a[i] * 2 + a[i + 1]) / 4; zs[i] = (b[i - 1] + b[i] * 2 + b[i + 1]) / 4; } } };
    smooth(40);
    const near = (x, z) => { let b = 0, bd = 1e18; for (let i = 0; i < xs.length; i++) { const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    // istasyon çevresini düzelt (peron ve tren düz dursun), dışa doğru yumuşakça karış
    const lock = new Uint8Array(xs.length), H = 16, B = 26;
    for (const s of this.st) {
      const i0 = clamp(near(s.x, s.z), H + 2, xs.length - H - 3), a = Math.max(0, i0 - H - 4), b = Math.min(xs.length - 1, i0 + H + 4);
      let tx = xs[b] - xs[a], tz = zs[b] - zs[a]; const l = Math.hypot(tx, tz); tx /= l; tz /= l; const cx = xs[i0], cz = zs[i0];
      for (let j = Math.max(0, i0 - H - B); j <= Math.min(xs.length - 1, i0 + H + B); j++) {
        const o = Math.abs(j - i0), q = o <= H ? 1 : 1 - (o - H) / B, w = q * q * (3 - 2 * q), al = (j - i0) * D;
        xs[j] = lerp(xs[j], cx + tx * al, w); zs[j] = lerp(zs[j], cz + tz * al, w); if (o <= H) lock[j] = 1;
      }
    }
    smooth(12, lock);
    const n = xs.length; this.X = xs; this.Z = zs; this.S = new Float64Array(n); for (let i = 1; i < n; i++) this.S[i] = this.S[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    this.len = this.S[n - 1];
    for (const s of this.st) { const i = near(s.x, s.z); s.s = this.S[i]; const q = this.at(s.s); s.cx = q.x; s.cz = q.z; s.tx = q.tx; s.tz = q.tz; }
    // harita çizimi için seyreltilmiş hat
    this.poly = []; for (let i = 0; i < n; i += 4) this.poly.push(xs[i], zs[i]); this.poly.push(xs[n - 1], zs[n - 1]);
  }
  at(s) {
    const S = this.S, n = S.length; s = clamp(s, 0, this.len - 1e-3); let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const f = (s - S[lo]) / (S[hi] - S[lo] || 1), X = this.X, Z = this.Z;
    const T = (i) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const t0 = T(lo), t1 = T(hi); let tx = lerp(t0[0], t1[0], f), tz = lerp(t0[1], t1[1], f); const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return { x: lerp(X[lo], X[hi], f), z: lerp(Z[lo], Z[hi], f), tx, tz };
  }
  local(k, x, z) { const s = this.st[k], dx = x - s.cx, dz = z - s.cz; return [dx * s.tx + dz * s.tz, -dx * s.tz + dz * s.tx]; }
  world(k, u, v) { const s = this.st[k]; return [s.cx + u * s.tx - v * s.tz, s.cz + u * s.tz + v * s.tx]; }
  nearestStation(x, z) { if (!this.ok) return null; let b = null; this.st.forEach((s, k) => { const d = Math.hypot(s.x - x, s.z - z); if (!b || d < b.d) b = { k, d }; }); return b; }
  nearestEntrance(x, z, R = 1e9, notK = -1) { if (!this.ok) return null; let b = null, bd = R; for (const e of this.ents) { if (e.k === notK) continue; const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; b = e; } } return b; }

  // ---------- sokaktaki girişler ----------
  // OSM noktasını kaldırıma çek, kapıyı yola döndür
  settle(e, final) {
    const w = this.w; let x = e.x, z = e.z;
    const free = (x, z) => { for (let a = 0; a < 8; a++) if (w.insideBuilding(x + Math.cos(a * 0.785) * 2.7, z + Math.sin(a * 0.785) * 2.7)) return false; const r = w.nearestRoad(x, z, 2.6, (q) => q.drive && !q.tu); return !r; };
    if (final && !free(x, z)) {
      let best = null, bd = 1e9;
      for (let R = 1; R <= 34 && !best; R += 1.5) for (let a = 0; a < 24; a++) { const X = x + Math.cos(a * 0.2618) * R, Z = z + Math.sin(a * 0.2618) * R; if (R < bd && free(X, Z)) { bd = R; best = [X, Z]; } }
      if (best) [x, z] = best;
    }
    const r = w.nearestRoad(x, z, 45, (q) => q.drive && !q.tu); let ox = 0, oz = 1;
    if (r) { const l = Math.hypot(r.qx - x, r.qz - z); if (l > 0.3) { ox = (r.qx - x) / l; oz = (r.qz - z) / l; } }
    e.x = x; e.z = z; e.out = [ox, oz]; if (final) e.set = true;
    const nr = w.nearestRoad(x, z, 60, (q) => !!q.n); e.name = nr ? nr.r.n : this.st[e.k].n;
  }
  entrances(dt, px, pz) {
    if (!this.ok) return; this.entT -= dt; if (this.entT > 0) return; this.entT = 0.7;
    for (const e of this.ents) {
      const d = Math.hypot(e.x - px, e.z - pz);
      if (!e.grp && d < 380 && this.api.ready(e.x, e.z)) this.buildEntrance(e);
      else if (e.grp && d > 520) { e.grp.userData.free(); e.grp = null; }
    }
  }
  buildEntrance(e) {
    if (!e.set) {
      this.settle(e, true);
      // çarpışma: üç duvar (kapı önü açık)
      const [ox, oz] = e.out, rx = -oz, rz = ox, y = this.w.ground(e.x, e.z), wall = (a0, a1, b0, b1) => { const P = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]; this.w.addCollider(P.flatMap(([a, b]) => [e.x + rx * a + ox * b, e.z + rz * a + oz * b]), y - 2, y + 3); };
      wall(-1.75, 1.75, -2.4, 0.2); wall(-1.75, -1.45, 0.2, 2.2); wall(1.45, 1.75, 0.2, 2.2);
    }
    const S = this.st[e.k], [ox, oz] = e.out, g = new G3(), gl = new G3();
    const steel = C('#4b5560'), dark = C('#2a3038'), blue = C('#1b4f9c'), lightC = C('#dfe5ea'), glass = C('#8fb4c8');
    // yerel eksen: x sağ, z = kapı yönü. Zemin eğimine karşı kaide biraz gömülü
    g.box(-1.75, -1.2, -2.4, 1.75, 0.12, 2.2, C('#9a978f')); g.box(-1.9, 2.62, -2.55, 1.9, 2.95, 2.45, blue); g.box(-1.86, 2.55, -2.5, 1.86, 2.62, 2.4, lightC);
    for (const x of [-1.7, 1.6]) for (const z of [-2.35, 0, 2.05]) g.box(x, 0.1, z, x + 0.1, 2.6, z + 0.1, steel);
    g.box(-1.72, 0.1, -2.38, 1.72, 2.6, -2.3, dark);
    for (const x of [-1.67, 1.64]) { gl.box(x, 0.5, -0.9, x + 0.03, 2.5, 2.1, glass); g.box(x - 0.02, 0.1, -0.9, x + 0.05, 0.5, 2.1, steel); g.box(x - 0.02, 0.1, -2.32, x + 0.05, 2.58, -0.9, blue); }
    g.box(-1.6, 0.12, -1.35, 1.6, 0.13, 2.1, C('#6d6a64'));
    const grp = new THREE.Group(), body = mesh(g, surfMat), gls = mesh(gl, glassMat); body.castShadow = body.receiveShadow = true;
    // içeride aşağı inen merdiven resmi (araziyi delmeden derinlik hissi)
    const stair = new THREE.Mesh(planeStair, stairMat()); stair.position.set(0, 1.33, -1.2);
    // tabela: durak adı
    const tex = canvasTex(512, 72, (c, w, h) => { c.fillStyle = '#1b4f9c'; c.fillRect(0, 0, w, h); drawIcon(c, 'durak', 44, h / 2, 26); c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; fitText(c, upTR(S.n), 86, h / 2 + 2, 400, 44); });
    const sm = new THREE.MeshBasicMaterial({ map: tex }), sg = new THREE.PlaneGeometry(3.4, 0.48), sign = new THREE.Mesh(sg, sm); sign.position.set(0, 2.79, 2.47);
    const sign2 = sign.clone(); sign2.position.z = -2.57; sign2.rotation.y = Math.PI;
    // M direği
    const pole = new G3(); pole.box(2.35, -0.6, 1.7, 2.47, 4.1, 1.82, steel); pole.box(1.96, 4.0, 1.66, 2.86, 4.9, 1.86, blue);
    const pm = mesh(pole, surfMat); pm.castShadow = true;
    const mg = new THREE.PlaneGeometry(0.84, 0.84), m1 = new THREE.Mesh(mg, mMat()); m1.position.set(2.41, 4.45, 1.875); const m2 = m1.clone(); m2.position.z = 1.645; m2.rotation.y = Math.PI;
    grp.add(body, gls, stair, sign, sign2, pm, m1, m2);
    grp.position.set(e.x, this.w.ground(e.x + ox * 2, e.z + oz * 2) - 0.02, e.z); grp.rotation.y = Math.atan2(ox, oz);
    grp.userData.free = () => { grp.removeFromParent(); body.geometry.dispose(); gls.geometry?.dispose(); pm.geometry.dispose(); sg.dispose(); mg.dispose(); tex.dispose(); sm.dispose(); };
    this.surface.add(grp); e.grp = grp;
  }
  // yayayken yanında olunan giriş
  door(x, z) { if (!this.ok) return null; for (const e of this.ents) { if (!e.grp) continue; const dx = x - e.x, dz = z - e.z, f = dx * e.out[0] + dz * e.out[1], s = Math.abs(-dx * e.out[1] + dz * e.out[0]); if (f > 0 && f < 5 && s < 2.4) return { e, f, s }; } return null; }

  // ---------- yer altı sahnesi ----------
  init() {
    if (this.scene) return;
    const sc = this.scene = new THREE.Scene(); sc.background = C('#040507'); sc.fog = new THREE.Fog('#040507', 45, 260);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#8b8f96', 2.5); sc.add(this.hemi); const d = new THREE.DirectionalLight('#fff6e6', 0.9); d.position.set(0.3, 1, 0.5); sc.add(d, d.target);
    this.halls = new Map(); this.vis = {}; this.people = [];
    this.lam = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.bas = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.tile = canvasTex(128, 128, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = 236 + ((i * 7 + j * 13) % 5) * 4; g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); } g.strokeStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 128); g.moveTo(0, i * 32); g.lineTo(128, i * 32); g.stroke(); } }, true);
    this.tileM = new THREE.MeshLambertMaterial({ map: this.tile, vertexColors: true });
    // ray yatağı: u boyunca travers, v boyunca iki ray
    this.railM = new THREE.MeshBasicMaterial({ vertexColors: true, map: canvasTex(64, 128, (g) => { g.fillStyle = '#3a3835'; g.fillRect(0, 0, 64, 128); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '160,150,140'},.14)`; g.fillRect(Math.random() * 64, Math.random() * 128, 3, 3); } g.fillStyle = '#6a665f'; for (const x of [6, 38]) g.fillRect(x, 22, 16, 84); g.fillStyle = '#c9ccd0'; g.fillRect(0, 40, 64, 5); g.fillRect(0, 83, 64, 5); }, true) });
    this.wallM = new THREE.MeshBasicMaterial({ vertexColors: true, map: canvasTex(128, 128, (g) => { g.fillStyle = '#8d8a84'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(Math.random() * 128, Math.random() * 128, 5, 4); } g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, 3, 128); g.fillStyle = '#2b2b2d'; for (const y of [30, 38, 46, 78]) g.fillRect(0, y, 128, 4); g.fillStyle = '#b5402e'; g.fillRect(0, 60, 128, 2); }, true) });
    this.buildTunnel(); this.rider = [];
    this.strip = canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = '#f3f5f7'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f63c9'; g.fillRect(70, 20, w - 140, 7); g.textAlign = 'center'; g.textBaseline = 'middle';
      this.st.forEach((s, i) => { const x = 70 + (w - 140) * i / (this.st.length - 1); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, 23, 10, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = '#1f63c9'; g.stroke(); g.fillStyle = '#1a2230'; fitText(g, s.n, x, 49, 150, 21, 700); });
    });
    this.stripM = new THREE.MeshBasicMaterial({ map: this.strip });
    this.carG = this.carGeos();
    for (const d of [1, -1]) this.vis[d] = this.makeTrain(d);
  }
  buildTunnel() {
    // istasyon dışındaki kesimler: iki ayrı tüp; ışıklar 20 m'de bir (hareket hissi)
    const inHall = (s) => this.st.some((q) => Math.abs(q.s - s) < HL - 0.01), step = 4, grp = this.tunnel = new THREE.Group(), white = C('#fff8e8');
    let F = new G3(), W = new G3(), L = new G3(), cnt = 0; const flush = () => { for (const [a, m] of [[F, this.railM], [W, this.wallM], [L, this.bas]]) if (a.p.length) grp.add(mesh(a, m)); F = new G3(); W = new G3(); L = new G3(); cnt = 0; };
    const cuts = []; for (let s = 0; s < this.len; s += step) cuts.push(s); cuts.push(this.len); for (const q of this.st) cuts.push(q.s - HL, q.s + HL);
    cuts.sort((a, b) => a - b);
    const lum = (s) => { const d = Math.abs(((s % 20) + 20) % 20 - 10); return 0.1 + 0.62 * Math.exp(-((d / 3.4) ** 2)); };
    for (let i = 0; i < cuts.length - 1; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1]; if (s1 - s0 < 0.05 || inHall((s0 + s1) / 2)) continue;
      const A = this.at(s0), B = this.at(s1), pt = (q, v, y) => [q.x - v * q.tz, y, q.z + v * q.tx], u0 = s0 / 4, u1 = s1 / 4, a = lum(s0), b = lum(s1), ca = new THREE.Color(a, a * 0.95, a * 0.85), cb = new THREE.Color(b, b * 0.95, b * 0.85), cl = [ca, cb, cb, ca];
      for (const d of [1, -1]) {
        const vi = 3.3 * d, vo = 7.2 * d, nn = [-A.tz * d, 0, A.tx * d], ni = [A.tz * d, 0, -A.tx * d];
        F.quad(pt(A, vi, 0), pt(B, vi, 0), pt(B, vo, 0), pt(A, vo, 0), [0, 1, 0], cl, [[u0 * 2, 0], [u1 * 2, 0], [u1 * 2, 1], [u0 * 2, 1]]);
        W.quad(pt(A, vi, 0), pt(B, vi, 0), pt(B, vi, 4.6), pt(A, vi, 4.6), nn, cl, [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
        W.quad(pt(A, vo, 0), pt(B, vo, 0), pt(B, vo, 4.6), pt(A, vo, 4.6), ni, cl, [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
        W.quad(pt(A, vi, 4.6), pt(B, vi, 4.6), pt(B, vo, 4.6), pt(A, vo, 4.6), [0, -1, 0], cl, [[u0, 0], [u1, 0], [u1, 0.2], [u0, 0.2]]);
      }
      if (Math.floor((s0 - 10) / 20) !== Math.floor((s1 - 10) / 20)) { const c0 = this.at(s1 - 0.7), c1 = this.at(s1 + 0.7); for (const d of [1, -1]) L.quad(pt(c0, 7.12 * d, 3.55), pt(c1, 7.12 * d, 3.55), pt(c1, 7.12 * d, 3.8), pt(c0, 7.12 * d, 3.8), [A.tz * d, 0, -A.tx * d], white); }
      if (++cnt >= 40) flush();
    }
    // uçları kapat
    for (const [s, dir] of [[0, 1], [this.len, -1]]) { const q = this.at(s), P = (v, y) => [q.x - v * q.tz, y, q.z + v * q.tx]; W.quad(P(-7.2, 0), P(7.2, 0), P(7.2, 4.6), P(-7.2, 4.6), [q.tx * dir, 0, q.tz * dir], C('#1a1a1a')); }
    flush(); this.scene.add(grp);
  }
  hall(k) {
    let h = this.halls.get(k); if (h) return h;
    const S = this.st[k], th = C(THEME[k % THEME.length]), pale = th.clone().lerp(C('#ffffff'), 0.72), g = new G3(), t = new G3(), b = new G3(), r = new G3();
    const conc = C('#b9b7b2'), wall = C('#d9dbdc'), yel = C('#f2c21a'), dark = C('#24272c'), steel = C('#9aa2aa'), lamp = C('#fffdf4'), wood = C('#a8763f');
    const uvq = (a, c) => [[0, 0], [a, 0], [a, c], [0, c]];
    // peron
    t.quad([-HL, PY, -PW], [HL, PY, -PW], [HL, PY, PW], [-HL, PY, PW], [0, 1, 0], C('#c9c4ba'), uvq(HL * 2 / 2.4, PW * 2 / 2.4));
    for (const d of [1, -1]) {
      g.quad([-HL, 0, PW * d], [HL, 0, PW * d], [HL, PY, PW * d], [-HL, PY, PW * d], [0, 0, d], conc);
      g.box(-HL, PY, Math.min(2.95 * d, 3.2 * d), HL, PY + 0.012, Math.max(2.95 * d, 3.2 * d), yel, '-y');
      // ray yatağı, dış duvar, renk bandı
      r.quad([-HL, 0, PW * d], [HL, 0, PW * d], [HL, 0, 7.6 * d], [-HL, 0, 7.6 * d], [0, 1, 0], C('#a8a8a8'), [[0, 0], [HL, 0], [HL, 1], [0, 1]]);
      t.quad([-HL, 0, 7.6 * d], [HL, 0, 7.6 * d], [HL, 5.4, 7.6 * d], [-HL, 5.4, 7.6 * d], [0, 0, -d], wall, uvq(HL * 2 / 2.4, 5.4 / 2.4));
      g.quad([-HL, 1.0, 7.57 * d], [HL, 1.0, 7.57 * d], [HL, 1.5, 7.57 * d], [-HL, 1.5, 7.57 * d], [0, 0, -d], th); g.quad([-HL, 3.35, 7.57 * d], [HL, 3.35, 7.57 * d], [HL, 3.47, 7.57 * d], [-HL, 3.47, 7.57 * d], [0, 0, -d], th);
      // uç yüzler: salon tünelden geniş/yüksek
      for (const e of [1, -1]) { const x = HL * e, n = [-e, 0, 0], q = (z0, z1, y0, y1) => g.quad([x, y0, z0 * d], [x, y0, z1 * d], [x, y1, z1 * d], [x, y1, z0 * d], n, conc); q(3.3, 7.6, 4.6, 5.4); q(7.2, 7.6, 0, 4.6); q(0, 3.3, 0, 5.4); }
      // tavan ışık hatları
      for (const z of [1.9, 5.2]) for (let x = -HL + 2; x < HL - 2; x += 5) b.box(x, 5.3, z * d - 0.14, x + 3.8, 5.36, z * d + 0.14, lamp, '+y');
      // yeraltı duvar tabelaları için çerçeve
      for (const x of [-30, -10, 10, 30]) g.box(x - 3.1, 1.95, Math.min(7.5 * d, 7.58 * d), x + 3.1, 3.05, Math.max(7.5 * d, 7.58 * d), dark);
    }
    t.quad([-HL, 5.4, -7.6], [HL, 5.4, -7.6], [HL, 5.4, 7.6], [-HL, 5.4, 7.6], [0, -1, 0], C('#a9adb2'), uvq(HL * 2 / 4.8, 15.2 / 4.8));
    // sütunlar, banklar, çöp kutusu
    for (let x = -28; x <= 28; x += 14) { g.box(x - 0.4, PY, -0.4, x + 0.4, 5.4, 0.4, pale, '+y-y'); g.box(x - 0.42, PY, -0.42, x + 0.42, PY + 0.25, 0.42, th, '-y'); g.box(x - 0.42, 3.6, -0.42, x + 0.42, 3.75, 0.42, th, ''); }
    for (let x = -21; x <= 21; x += 14) { for (const d of [1, -1]) g.box(x - 1.4, PY + 0.4, Math.min(0.08 * d, 0.55 * d), x + 1.4, PY + 0.47, Math.max(0.08 * d, 0.55 * d), wood); g.box(x - 1.4, PY + 0.47, -0.04, x + 1.4, PY + 0.95, 0.04, wood); for (const q of [-1.1, 1.1]) g.box(x + q - 0.05, PY, -0.4, x + q + 0.05, PY + 0.4, 0.4, steel); }
    // iki uçta merdiven
    for (const e of [1, -1]) {
      const n = 26, x0 = 36, dx = 0.42, dy = 0.17;
      for (let i = 0; i < n; i++) { const a = (x0 + i * dx) * e, c = (x0 + (i + 1) * dx) * e, y = PY + (i + 1) * dy; g.box(Math.min(a, c), y - dy, -1.5, Math.max(a, c), y, 1.5, i % 2 ? C('#a7a29a') : C('#b7b2a9'), '-y'); }
      const X = (x0 + n * dx) * e; for (const s of [1, -1]) {
        const z = 1.56 * s; g.quad([x0 * e, PY, z], [X, PY, z], [X, PY + n * dy + 1, z], [x0 * e, PY + 1, z], [0, 0, s], pale); g.quad([x0 * e, PY, z - 0.06 * s], [X, PY, z - 0.06 * s], [X, PY + n * dy + 1, z - 0.06 * s], [x0 * e, PY + 1, z - 0.06 * s], [0, 0, -s], pale);
        g.quad([x0 * e, PY + 1, z + 0.03 * s], [X, PY + n * dy + 1, z + 0.03 * s], [X, PY + n * dy + 1, z - 0.09 * s], [x0 * e, PY + 1, z - 0.09 * s], [0, 1, 0], steel);
      }
      b.quad([X + 0.02 * e, PY + 1.5, -1.5], [X + 0.02 * e, PY + 1.5, 1.5], [X + 0.02 * e, 5.38, 1.5], [X + 0.02 * e, 5.38, -1.5], [-e, 0, 0], C('#dfeaf5'));
    }
    const grp = new THREE.Group(); grp.add(mesh(g, this.lam), mesh(t, this.tileM), mesh(b, this.bas), mesh(r, this.railM));
    // durak adı tabelaları (duvarda ve asılı)
    const nt = canvasTex(512, 92, (c, w, H) => { c.fillStyle = '#1b4f9c'; c.fillRect(0, 0, w, H); drawIcon(c, 'durak', 48, H / 2, 30); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; fitText(c, upTR(S.n), 290, H / 2 + 2, 400, 54); });
    const nm = new THREE.MeshBasicMaterial({ map: nt }), ng = new THREE.PlaneGeometry(6, 1.08);
    for (const d of [1, -1]) for (const x of [-30, -10, 10, 30]) { const m = new THREE.Mesh(ng, nm); m.position.set(x, 2.5, 7.48 * d); m.rotation.y = d > 0 ? Math.PI : 0; grp.add(m); }
    // çıkış tabelaları
    const xg = new THREE.PlaneGeometry(3, 0.5);
    for (const e of [1, -1]) {
      const en = this.exitFor(k, 20 * e, 0), xt = canvasTex(512, 86, (c, w, H) => { c.fillStyle = '#0f7a3d'; c.fillRect(0, 0, w, H); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.font = '800 34px system-ui, sans-serif'; c.fillText('ÇIKIŞ', 256, 25); fitText(c, en ? en.name : S.n, 256, 60, 480, 30, 600); });
      const m = new THREE.Mesh(xg, new THREE.MeshBasicMaterial({ map: xt })); m.position.set(34.6 * e, 3.75, 0); m.rotation.y = -e * Math.PI / 2; grp.add(m);
    }
    // sıradaki tren panosu
    const bc = document.createElement('canvas'); bc.width = 512; bc.height = 96; const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
    const bm = new THREE.MeshBasicMaterial({ map: bt }), bg = new THREE.PlaneGeometry(3.2, 0.6);
    for (const x of [-14, 14]) for (const s of [1, -1]) { const m = new THREE.Mesh(bg, bm); m.position.set(x + s * 0.45, 3.2, 0); m.rotation.y = s * Math.PI / 2; m.scale.setScalar(0.92); grp.add(m); }
    grp.position.set(S.cx, 0, S.cz); grp.rotation.y = Math.atan2(-S.tz, S.tx); this.scene.add(grp);
    h = { grp, bc, bt, last: '' }; this.halls.set(k, h); return h;
  }
  board(k) {
    const h = this.hall(k), row = (d) => { const end = this.st[d > 0 ? this.st.length - 1 : 0].n; if ((d > 0 && k === this.st.length - 1) || (d < 0 && k === 0)) return ['Son durak', '']; const T = this.tr[d]; if (!T || T.k !== k) return [end, '–']; if (T.state === 'dwell') return [end, 'PERONDA']; const m = this.eta(T); return [end, m < 60 ? Math.max(1, Math.round(m / 5) * 5) + ' sn' : Math.ceil(m / 60) + ' dk']; };
    const a = row(1), b = row(-1), key = a + '|' + b; if (key === h.last) return; h.last = key;
    const g = h.bc.getContext('2d'); g.fillStyle = '#0c0d10'; g.fillRect(0, 0, 512, 96); g.textBaseline = 'middle'; g.fillStyle = '#ffb52e';
    [a, b].forEach((r, i) => { g.textAlign = 'left'; fitText(g, r[0], 18, 26 + i * 46, 300, 34, 700); g.textAlign = 'right'; g.font = '700 34px system-ui, sans-serif'; g.fillText(r[1], 494, 26 + i * 46); }); h.bt.needsUpdate = true;
  }

  // ---------- tren ----------
  carGeos() {
    const g = new G3(), l = new G3(), gl = new G3(), sp = new G3(), A = new G3(), B = new G3(), cab = new G3(), cabL = new G3();
    const W = 1.45, white = C('#e9edf0'), band = C('#1f63c9'), acc = C('#e8553b'), inn = C('#dfe3e6'), floor = C('#5b6068'), seat = C('#1f6fae'), pole = C('#f0b429'), dark = C('#23272d'), lamp = C('#ffffff'), hx = 9.2;
    const seg = [[-hx, -6.75], [-5.25, -0.75], [0.75, 5.25], [6.75, hx]], y0 = PY, yW = PY + 0.95, yT = PY + 1.95, yR = PY + 2.42;
    g.box(-hx, 0.38, -W, hx, y0 - 0.06, W, dark); g.quad([-hx, y0 + 0.02, -W], [hx, y0 + 0.02, -W], [hx, y0 + 0.02, W], [-hx, y0 + 0.02, W], [0, 1, 0], floor);
    for (const x of [-6.4, 6.4]) g.box(x - 1.3, 0.02, -1.1, x + 1.3, 0.4, 1.1, C('#15171a'));
    g.box(-hx, yR, -W, hx, yR + 0.16, W, C('#c3c9ce')); g.box(-hx + 0.4, yR + 0.16, -1.1, hx - 0.4, yR + 0.3, 1.1, C('#aab1b7'));
    for (const s of [1, -1]) {
      const zo = W * s, zi = (W - 0.09) * s, za = Math.min(zo, zi), zb = Math.max(zo, zi);
      for (const [a, b] of seg) {
        g.box(a, y0 - 0.06, za, b, y0 + 0.55, zb, band); g.box(a, y0 + 0.55, za, b, yW, zb, white); g.box(a, yT, za, b, yR, zb, white);
        g.box(a, yW, za, a + 0.12, yT, zb, white); g.box(b - 0.12, yW, za, b, yT, zb, white);
        gl.quad([a + 0.12, yW, zo], [b - 0.12, yW, zo], [b - 0.12, yT, zo], [a + 0.12, yT, zo], [0, 0, s], C('#7f9db0'));
        g.quad([a, y0, zi - 0.005 * s], [b, y0, zi - 0.005 * s], [b, yW, zi - 0.005 * s], [a, yW, zi - 0.005 * s], [0, 0, -s], inn);
        // koltuk
        if (b - a > 1.5) { const q = (z) => z * s, m = (p, r) => [Math.min(q(p), q(r)), Math.max(q(p), q(r))]; const [c0, c1] = m(0.95, 1.36), [d0, d1] = m(1.28, 1.36); g.box(a + 0.15, y0 + 0.3, c0, b - 0.15, y0 + 0.46, c1, seat); g.box(a + 0.15, y0 + 0.46, d0, b - 0.15, y0 + 0.95, d1, seat); g.box(a + 0.15, y0 + 0.02, m(1.1, 1.3)[0], b - 0.15, y0 + 0.3, m(1.1, 1.3)[1], dark); }
      }
      for (const x of DOORS) {
        g.box(x - 0.75, y0 + 2.05, za, x + 0.75, yR, zb, white); g.box(x - 0.75, y0 - 0.06, za, x + 0.75, y0 + 0.02, zb, acc);
        sp.quad([x - 1.5, yT + 0.06, zi - 0.012 * s], [x + 1.5, yT + 0.06, zi - 0.012 * s], [x + 1.5, yR - 0.02, zi - 0.012 * s], [x - 1.5, yR - 0.02, zi - 0.012 * s], [0, 0, -s], lamp, s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [1 - u, v]) : undefined);
        for (const q of [-0.95, 0.95]) g.box(x + q - 0.022, y0, 0.83 * s - 0.022, x + q + 0.022, yR, 0.83 * s + 0.022, pole);
      }
      for (const x of [-3, 3]) g.box(x - 2.2, yR - 0.42, 0.72 * s - 0.018, x + 2.2, yR - 0.385, 0.72 * s + 0.018, pole);
      // ışık şeridi
      l.box(-hx + 0.3, yR - 0.03, Math.min(0.42 * s, 0.6 * s), hx - 0.3, yR - 0.005, Math.max(0.42 * s, 0.6 * s), lamp, '+y');
      g.quad([-hx, yR - 0.004, 0], [hx, yR - 0.004, 0], [hx, yR - 0.004, W * s], [-hx, yR - 0.004, W * s], [0, -1, 0], C('#f1f3f4'));
      // kapı kanatları (iki yöne kayar): çerçeve + cam boşluğu
      const zl = (W + 0.015) * s, zm = (W - 0.03) * s, z0 = Math.min(zl, zm), z1 = Math.max(zl, zm);
      for (const x of DOORS) for (const [acu, a, b] of [[A, x - 0.75, x], [B, x, x + 0.75]]) { const S = s > 0 ? acu.pos ??= new G3() : acu.neg ??= new G3(); S.box(a, y0 - 0.02, z0, b, yW, z1, acc); S.box(a, yT, z0, b, y0 + 2.05, z1, acc); S.box(a, yW, z0, a + 0.1, yT, z1, acc); S.box(b - 0.1, yW, z0, b, yT, z1, acc); }
    }
    // vagon ucu geçiş çerçevesi
    for (const x of [-hx, hx - 0.08]) for (const s of [1, -1]) { g.box(x, y0, Math.min(0.62 * s, W * s), x + 0.08, yR, Math.max(0.62 * s, W * s), white); if (s > 0) g.box(x, y0 + 2.0, -0.62, x + 0.08, yR, 0.62, white); }
    g.box(hx, y0 - 0.02, -0.62, hx + 0.21, y0 + 0.02, 0.62, dark); g.box(-hx - 0.21, y0 - 0.02, -0.62, -hx, y0 + 0.02, 0.62, dark);
    // körük
    for (const e of [1, -1]) for (const s of [1, -1]) { const a = hx * e, b = (hx + 0.21) * e; g.quad([a, y0, 0.66 * s], [b, y0, 0.66 * s], [b, y0 + 2.05, 0.66 * s], [a, y0 + 2.05, 0.66 * s], [0, 0, -s], dark); g.quad([a, y0, 0.67 * s], [b, y0, 0.67 * s], [b, y0 + 2.05, 0.67 * s], [a, y0 + 2.05, 0.67 * s], [0, 0, s], dark); }
    // kabin (yerel +x ucu)
    cab.box(hx, 0.38, -W, hx + 0.55, y0 + 0.8, W, band); cab.box(hx, y0 + 0.8, -W, hx + 0.42, yR + 0.16, W, white); cab.box(hx + 0.4, y0 + 0.95, -1.25, hx + 0.45, yR - 0.05, 1.25, C('#0d1218'));
    cab.quad([hx - 0.09, y0, -0.64], [hx - 0.09, y0, 0.64], [hx - 0.09, y0 + 2.05, 0.64], [hx - 0.09, y0 + 2.05, -0.64], [-1, 0, 0], C('#c9ced2'));
    for (const z of [-1.05, 1.05]) cabL.box(hx + 0.55, y0 + 0.25, z - 0.16, hx + 0.58, y0 + 0.45, z + 0.16, lamp);
    const o = { body: g.geo(), light: l.geo(), glass: gl.geo(), strip: sp.geo(), cab: cab.geo(), cabL: cabL.geo(), Ap: A.pos.geo(), An: A.neg.geo(), Bp: B.pos.geo(), Bn: B.neg.geo() };
    return o;
  }
  makeTrain(dir) {
    const G = this.carG, T = { dir, cars: [], grp: new THREE.Group() };
    for (let i = 0; i < NC; i++) {
      const c = new THREE.Group(), add = (g, m) => { const q = new THREE.Mesh(g, m); c.add(q); return q; };
      add(G.body, this.lam); add(G.light, this.bas); add(G.strip, this.stripM); const gl = add(G.glass, trainGlass); gl.renderOrder = 2;
      const d = { Ap: add(G.Ap, this.lam), Bp: add(G.Bp, this.lam), An: add(G.An, this.lam), Bn: add(G.Bn, this.lam) };
      if (i === 0 || i === NC - 1) { const k = new THREE.Group(); k.add(new THREE.Mesh(G.cab, this.lam), new THREE.Mesh(G.cabL, this.bas)); if (i === 0) k.rotation.y = Math.PI; c.add(k); }
      T.grp.add(c); T.cars.push({ g: c, d, x: 0, z: 0, tx: 1, tz: 0 });
    }
    T.grp.visible = false; this.scene.add(T.grp);
    // yolcular (vagonların içinde)
    T.pax = []; const n = this.Q.lq ? 5 : 10;
    for (let i = 0; i < n; i++) {
      const p = makePerson({ seed: Math.random(), blob: true, lod: 1 }), car = T.cars[i % NC], sit = i % 3 !== 2, s = i % 2 ? 1 : -1;
      if (sit) { animate(p, 0, 0, 'sit'); p.userData.bones.hips.position.y = 0.56; p.position.set(pick([-4.4, -3.4, -2.4, 1.6, 2.6, 3.6]) + Math.random() * 0.3, PY + 0.02, 1.08 * s); p.rotation.y = s > 0 ? 0 : Math.PI; }
      else { animate(p, 0, 0); p.position.set(pick([-4.6, -1.6, 1.6, 4.6]), PY + 0.02, 0.45 * s); p.rotation.y = Math.random() * 6; }
      p.children[0].castShadow = false; car.g.add(p); T.pax.push(p);
    }
    return T;
  }
  // tren ortası s'de; vagonları hatta yerleştir
  placeTrain(T) {
    const V = this.vis[T.dir], v = TV * T.dir;
    V.cars.forEach((c, i) => {
      const sc = T.s + (i - (NC - 1) / 2) * CL, a = this.at(sc - 6.4), b = this.at(sc + 6.4);
      const ax = a.x - v * a.tz, az = a.z + v * a.tx, bx = b.x - v * b.tz, bz = b.z + v * b.tx, l = Math.hypot(bx - ax, bz - az) || 1;
      c.x = (ax + bx) / 2; c.z = (az + bz) / 2; c.tx = (bx - ax) / l; c.tz = (bz - az) / l;
      c.g.position.set(c.x, 0, c.z); c.g.rotation.y = Math.atan2(-c.tz, c.tx);
      // peron tarafı: yerel z = -dir
      const o = T.door * 0.7; c.d.Ap.position.x = T.dir < 0 ? -o : 0; c.d.Bp.position.x = T.dir < 0 ? o : 0; c.d.An.position.x = T.dir > 0 ? -o : 0; c.d.Bn.position.x = T.dir > 0 ? o : 0;
    });
    V.grp.visible = true;
  }
  eta(T) { const D = Math.max(0, (this.st[T.k].s - T.s) * T.dir); return D < 230 ? Math.sqrt(2 * D / ACC) : 20 + (D - 230) / VMAX; }
  // k durağına ~sec saniye sonra varacak tren
  approach(d, k, sec) {
    if ((d > 0 && k === this.st.length - 1) || (d < 0 && k === 0)) return null; // son durağa boş tren gelmez
    const S = this.st[k].s, D = sec < 20 ? 0.5 * ACC * sec * sec : 230 + (sec - 20) * VMAX;
    const s = clamp(S - d * D, 32, this.len - 32); const T = { dir: d, k, s, v: Math.min(VMAX, Math.sqrt(2 * ACC * Math.abs(S - s))), state: 'run', t: 0, door: 0, wait: 0 };
    // hattın ucundan geliyorsa (dar mesafe) bekleyip çıkar
    const real = this.eta(T); if (sec > real + 1) T.wait = sec - real; if (T.wait) T.v = 0;
    return T;
  }

  // ---------- giriş / çıkış ----------
  enter(k) {
    this.init(); this.k = k; this.u = this.v = 0; this.ride = null; this.mode = 'platform'; this.hall(k); this.tr = { 1: this.approach(1, k, 7 + Math.random() * 3), [-1]: this.approach(-1, k, 17 + Math.random() * 5) };
    if (!this.tr[1]) this.tr[-1] = this.approach(-1, k, 9);
    this.crowd(k); this.showOnly();
  }
  crowd(k) {
    for (const q of this.people) disposePerson(q.p); this.people = [];
    const n = this.Q.lq ? 5 : 11;
    for (let i = 0; i < n; i++) this.addWaiter(k, (Math.random() - 0.5) * 60);
  }
  addWaiter(k, u, walkIn = false) {
    const p = makePerson({ seed: Math.random(), blob: true, lod: 1 }); p.children[0].castShadow = false; let d = Math.random() < 0.5 ? 1 : -1; if (k === this.st.length - 1) d = -1; if (k === 0) d = 1;
    const q = { p, k, u, v: (1.7 + Math.random() * 0.9) * d, d, h: 0, st: 'wait', tu: 0, tv: 0, sp: 1.1 + Math.random() * 0.5 };
    if (walkIn) { q.st = 'go'; q.tu = (Math.random() - 0.5) * 50; q.tv = q.v; q.v = 0.6 * d; }
    this.scene.add(p); this.people.push(q); this.setPerson(q, 0, 0); return q;
  }
  setPerson(q, dt, v) {
    const [x, z] = this.world(q.k, q.u, q.v), S = this.st[q.k]; q.p.position.set(x, PY, z);
    if (q.st === 'wait' && !v) { const fx = -S.tz * q.d, fz = S.tx * q.d; q.h = Math.atan2(-fx, -fz); }
    q.p.rotation.y += angDiff(q.p.rotation.y, q.h) * (dt ? Math.min(1, dt * 7) : 1); animate(q.p, dt, v);
  }
  updatePeople(dt) {
    const k = this.mode === 'platform' ? this.k : this.near; if (k === undefined || k < 0) return;
    for (let i = this.people.length - 1; i >= 0; i--) {
      const q = this.people[i], T = this.tr[q.d]; let v = 0;
      if (q.st === 'wait' && T && T.k === q.k && T.state === 'dwell' && T.door > 0.9 && T.t < DWELL - 4) { // en yakın kapıya yürü
        let b = 0, bd = 1e9; for (let c = 0; c < NC; c++) for (const x of DOORS) { const u = (c - 1) * CL + x; if (Math.abs(u - q.u) < bd) { bd = Math.abs(u - q.u); b = u; } }
        if (bd < 9) { q.st = 'board'; q.tu = b + (Math.random() - 0.5) * 0.5; q.tv = 5 * q.d; }
      }
      if (q.st !== 'wait') {
        // önce kapı hizasına, sonra içeri
        const line = q.st === 'board' && Math.abs(q.u - q.tu) > 0.35, tu = q.tu, tv = line ? 2.7 * q.d : q.tv, du = tu - q.u, dv = tv - q.v, l = Math.hypot(du, dv);
        if (l < 0.12) { if (q.st === 'board' || q.st === 'out') { disposePerson(q.p); this.people.splice(i, 1); continue; } q.st = 'wait'; }
        else { v = q.sp * (q.st === 'board' ? 1.25 : 1); const m = Math.min(l, v * dt); q.u += du / l * m; q.v += dv / l * m; const S = this.st[q.k], fx = du * S.tx - dv * S.tz, fz = du * S.tz + dv * S.tx; q.h = Math.atan2(-fx, -fz); }
        if (q.st === 'board' && T && T.door < 0.5) { q.st = 'wait'; q.v = 2.4 * q.d; }
      }
      q.p.visible = q.k === k; if (q.p.visible) this.setPerson(q, dt, v);
    }
  }
  // iniş sonrası peronu canlandır
  alight(T) {
    if (this.people.filter((q) => q.k === T.k).length > (this.Q.lq ? 7 : 16)) return; const n = this.Q.lq ? 1 : 3;
    for (let i = 0; i < n; i++) { const q = this.addWaiter(T.k, (pick([-1, 0, 1])) * CL + pick(DOORS)); q.d = T.dir; q.v = 3.9 * T.dir; q.st = 'out'; q.tu = 38 * (q.u > 0 ? 1 : -1); q.tv = (Math.random() - 0.5) * 1.6; }
  }
  exitFor(k, u, v) {
    let b = null, bs = 1e9; for (const e of this.ents) { if (e.k !== k) continue; const [eu, ev] = this.local(k, e.x, e.z), s = (Math.sign(eu) === Math.sign(u) ? 0 : 500) + (Math.sign(ev) === Math.sign(v || 1) ? 0 : 40) + Math.abs(ev) * 0.1; if (s < bs) { bs = s; b = e; } } return b;
  }
  showOnly() { if (!this.scene) return; const s = this.mode === 'train' ? this.ride.s : this.st[this.k].s; for (const [k, h] of this.halls) h.grp.visible = Math.abs(this.st[k].s - s) < 330; }

  // yüzeyden iniş
  async goDown(e) {
    if (this.busy) return; this.busy = true; const P = this.api.player;
    try {
      await this.api.fade(() => {
        const paid = P.money >= 20; if (paid) { P.money -= 20; this.api.sfx('coin', { vol: 0.35 }); }
        this.enter(e.k); const [eu] = this.local(e.k, e.x, e.z), sg = eu >= 0 ? 1 : -1; this.u = 33.5 * sg; this.v = 0; this.sync();
        const S = this.st[e.k], h = Math.atan2(S.tx * sg, S.tz * sg); P.heading = h; this.api.look(h, 0.16);
        this.surface.remove(P.mesh); this.scene.add(P.mesh); P.mesh.visible = true; this.camOK = false; this.api.onMode();
        this.api.toast(`${upTR(S.n)} İSTASYONU\n${paid ? 'Bilet −₺20' : 'Güvenlik abi geçiverdi'}`, 2.4);
      });
    } finally { this.busy = false; }
  }
  async goUp() {
    if (this.busy) return; this.busy = true; const e = this.exitFor(this.k, this.u, this.v), S = this.st[this.k];
    try {
      const x = e ? e.x + e.out[0] * 2.9 : S.cx, z = e ? e.z + e.out[1] * 2.9 : S.cz, h = e ? Math.atan2(-e.out[0], -e.out[1]) : 0;
      await this.api.travel(x, z, h, 'Yeryüzüne çıkılıyor…', () => { this.leave(); if (e) { this.entT = 0; this.entrances(1, x, z); return { x: e.x + e.out[0] * 2.9, z: e.z + e.out[1] * 2.9, h: Math.atan2(-e.out[0], -e.out[1]) }; } });
    } finally { this.busy = false; }
  }
  // hata durumunda da kullanılır: yer altını kapat
  leave() {
    const P = this.api.player; this.mode = null; this.k = -1; this.ride = null; for (const q of this.people) disposePerson(q.p); this.people = [];
    this.scene.remove(P.mesh); this.surface.add(P.mesh); P.mesh.visible = true; this.api.train(0, 0, 0, false, 0); this.api.onMode();
  }
  sync() { const P = this.api.player, [x, z] = this.world(this.k, this.u, this.v); P.x = x; P.z = z; P.y = PY + Math.max(0, Math.abs(this.u) - 36) * 0.405 * (Math.abs(this.v) < 1.5 ? 1 : 0); P.vy = 0; }

  // en yakın açık kapı (yerel u) ya da null
  openDoor(maxD) {
    let b = null, bd = maxD; for (const d of [1, -1]) { const T = this.tr[d]; if (!T || T.state !== 'dwell' || T.k !== this.k || T.door < 0.8) continue; for (let c = 0; c < NC; c++) for (const x of DOORS) { const u = (c - 1) * CL + x, D = Math.hypot(u - this.u, 3.6 * d - this.v); if (D < bd) { bd = D; b = { T, c, x, u }; } } } return b;
  }
  boardTrain(o) {
    const P = this.api.player; this.ride = o.T; this.mode = 'train'; this.car = o.c; this.a = o.x; this.b = 0; P.mesh.visible = false; this.camOK = false; this.lastYaw = null;
    const c = this.vis[o.T.dir].cars[this.car], d = o.T.dir, fx = c.tx * d, fz = c.tz * d; this.api.look(Math.atan2(-fx, -fz) + 0.5 * d, 0.06); this.api.onMode();
    const end = this.st[d > 0 ? this.st.length - 1 : 0].n; this.api.toast(`${upTR(end)} yönü`, 1.6);
  }
  alightPlayer(x) {
    const T = this.ride, P = this.api.player; this.k = T.k; this.mode = 'platform'; this.u = (this.car - 1) * CL + x; this.v = 2.6 * T.dir; this.ride = null; P.mesh.visible = true; this.camOK = false; this.sync();
    const S = this.st[this.k], h = Math.atan2(S.tz * T.dir, -S.tx * T.dir); P.heading = h; this.api.look(h, 0.16); this.api.onMode(); this.api.toast(upTR(S.n), 1.6);
  }
  nearDoor() { let b = 0, bd = 1e9; for (const x of DOORS) if (Math.abs(x - this.a) < bd) { bd = Math.abs(x - this.a); b = x; } return [b, bd]; }
  // F / BİN
  interact() {
    if (this.busy) return;
    if (this.mode === 'platform') {
      const o = this.openDoor(7); if (o) return this.boardTrain(o);
      if (Math.abs(this.u) > 27) return void this.goUp();
      this.api.toast('Treni bekle ya da\nuçtaki merdivenden çık', 1.6);
    } else if (this.mode === 'train') { if (this.ride.state === 'dwell' && this.ride.door > 0.6) this.alightPlayer(this.nearDoor()[0]); else this.api.toast('Kapılar istasyonda açılır', 1.3); }
  }
  // Boşluk / ATLA: sonraki durağa hızlı geç
  async skip() {
    const T = this.ride; if (this.busy || this.mode !== 'train' || T.state !== 'run') return; const D = (this.st[T.k].s - T.s) * T.dir; if (D < 190) return; this.busy = true;
    try { await this.api.fade(() => { T.s = this.st[T.k].s - T.dir * 130; T.v = Math.sqrt(2 * ACC * 130); this.lastYaw = null; this.stepTrain(T, 0.01); this.moveRider(0, 0, 0); this.camOK = false; }); } finally { this.busy = false; }
  }

  // ---------- kare güncellemesi ----------
  stepTrain(T, dt) {
    const S = this.st[T.k].s;
    if (T.wait > 0) { T.wait -= dt; return; }
    if (T.state === 'run') {
      const D = (S - T.s) * T.dir; if (!T.ann && D < 270 && dt > 0 && this.mode === 'platform' && T.k === this.k) { T.ann = true; this.api.announce(`${this.st[T.dir > 0 ? this.st.length - 1 : 0].n} yönüne gidecek tren, istasyona geliyor. Lütfen sarı çizgiyi geçmeyin.`); }
      const v0 = T.v, lim = Math.min(VMAX, Math.sqrt(Math.max(0, 2 * ACC * D)) + 0.15); T.v = T.v < lim ? Math.min(lim, T.v + ACC * dt) : lim; if (dt > 0) T.acc = (T.v - v0) / dt;
      T.s += T.dir * Math.min(T.v * dt, Math.max(0, D)); if ((S - T.s) * T.dir < 0.04) { T.s = S; T.v = 0; T.state = 'dwell'; T.t = 0; T.rang = false; T.out = false; }
    } else {
      T.t += dt; const open = clamp(T.t - 0.6, 0, 1), close = clamp(DWELL - T.t, 0, 1); T.door = Math.min(open, close); const here = this.mode === 'platform' ? this.k === T.k : this.ride === T;
      if (here && !T.o) { T.o = 1; this.api.sfx('kapi', { vol: 0.6 }); }
      if (T.door > 0.9 && !T.out) { T.out = true; this.alight(T); }
      if (here && !T.rang && T.t > DWELL - 3) { T.rang = true; this.api.sfx('uyari', { vol: 0.3 }); this.api.sfx('kapi', { vol: 0.6, delay: 2.1 }); }
      if (T.t >= DWELL + 0.6) {
        T.door = 0; T.o = 0; const last = T.dir > 0 ? this.st.length - 1 : 0;
        if (T.k === last) { if (this.ride === T) { this.alightPlayer(this.nearDoor()[0]); this.api.toast('Son durak, tren servis dışı', 2); } T.gone = true; } else { T.k += T.dir; T.state = 'run'; T.t = 0; T.ann = false; if (this.ride === T) this.api.announce(`Gelecek istasyon, ${this.st[T.k].n}.`); }
      }
    }
  }
  update(dt, ax, run) {
    const P = this.api.player; if (this.busy) { ax = [0, 0]; }
    for (const d of [1, -1]) {
      let T = this.tr[d]; if (!T) { this.vis[d].grp.visible = false; continue; }
      this.stepTrain(T, dt); if (!this.mode) return;
      if (T.gone) { const V = this.vis[d]; T.t += dt; V.grp.visible = false; this.tr[d] = null; continue; }
      this.placeTrain(T);
      // oyuncudan uzaklaşan treni geri çevir: yeni sefer
      if (this.ride !== T) { const k = this.mode === 'platform' ? this.k : this.ride.k; if (T.k !== k && Math.abs(T.s - this.st[k].s) > 240 && (this.mode === 'platform' || T.state === 'run')) this.tr[d] = this.approach(d, k, this.mode === 'platform' ? 18 + Math.random() * 14 : 30 + Math.random() * 30); }
    }
    const [f, s] = ax, yaw = this.api.yaw();
    if (this.mode === 'platform') {
      const S = this.st[this.k]; const fx = -Math.sin(yaw), fz = -Math.cos(yaw); let mx = fx * f - fz * s, mz = fz * f + fx * s; const l = Math.hypot(mx, mz); let v = 0;
      if (l > 0.08) {
        const sp = run ? 5.6 : 2.6; mx /= Math.max(1, l); mz /= Math.max(1, l); v = sp * Math.min(1, l); const pu = this.u;
        this.u += (mx * S.tx + mz * S.tz) * sp * dt; this.v += (-mx * S.tz + mz * S.tx) * sp * dt; P.heading += angDiff(P.heading, Math.atan2(-mx, -mz)) * Math.min(1, dt * 10);
        // açık kapıdan yürüyerek binme
        const o = Math.abs(this.v) > 3.35 ? this.openDoor(1.1) : null; if (o && Math.abs(o.u - this.u) < 0.8) { this.boardTrain(o); this.camera2 = 1; return; }
        this.v = clamp(this.v, -3.3, 3.3);
        // sütunlar ve banklar
        for (let x = -28; x <= 28; x += 7) { const bank = ((x + 28) / 7) % 2 === 1, hw = bank ? 1.65 : 0.72, hv = bank ? 0.85 : 0.72, du = this.u - x, dv = this.v; if (Math.abs(du) < hw && Math.abs(dv) < hv) { if (hw - Math.abs(du) < hv - Math.abs(dv)) this.u = x + Math.sign(du || 1) * hw; else this.v = Math.sign(dv || 1) * hv; } }
        // merdiven
        const sg = Math.sign(this.u), au = Math.abs(this.u); if (au > 35.8) { if (Math.abs(pu) <= 35.8 ? Math.abs(this.v) < 1.45 : Math.abs(this.v) < 1.5) { this.v = clamp(this.v, -1.2, 1.2); if (au > 39.6) { this.u = 39.6 * sg; this.sync(); this.goUp(); } } else { this.v = Math.sign(this.v) * Math.max(1.95, Math.abs(this.v)); this.u = clamp(this.u, -HL + 1, HL - 1); } }
      }
      this.sync(); P.speed = v; animate(P.mesh, dt, v); P.mesh.position.set(P.x, P.y, P.z); P.mesh.rotation.y = P.heading; this.near = this.k;
    } else if (this.mode === 'train') { this.moveRider(dt, f, s); if (this.mode !== 'train') return; }
    this.updatePeople(dt);
    this.bT = (this.bT || 0) - dt; if (this.bT <= 0) {
      this.bT = 0.5; if (this.mode === 'train') { const T = this.ride, D = Math.abs(this.st[T.k].s - T.s); this.hall(T.k); if (D < 330 && this.near !== T.k) { this.near = T.k; for (const q of this.people) disposePerson(q.p); this.people = []; this.crowd(T.k); } } this.showOnly();
      this.board(this.mode === 'platform' ? this.k : this.ride.k);
      if (this.mode === 'platform' && this.people.length < (this.Q.lq ? 4 : 9)) this.addWaiter(this.k, (Math.random() < 0.5 ? -1 : 1) * 34, true);
    }
    // ses: trene yakınlık × hız
    let n = 0, q = null; for (const d of [1, -1]) { const T = this.tr[d]; if (!T) continue; const D = this.ride === T ? 0 : Math.abs(T.s - (this.mode === 'platform' ? this.st[this.k].s + this.u : this.ride.s)); const c = this.ride === T ? 0.8 : clamp(1 - D / 190, 0, 1); if (c * (T.v + 0.1) > n * ((q?.v || 0) + 0.1)) { n = c; q = T; } } this.api.train(n, q ? q.v / VMAX : 0, q?.acc || 0, !!q && this.ride === q, q ? q.v : 0);
  }
  moveRider(dt, f, s) {
    const T = this.ride, P = this.api.player, V = this.vis[T.dir]; let c = V.cars[this.car]; const yaw = this.api.yaw(), carH = Math.atan2(-c.tx, -c.tz);
    // tren dönerken bakış da onunla döner
    if (this.lastYaw !== null && this.lastCar === this.car) { const d = angDiff(this.lastYaw, carH); if (Math.abs(d) < 0.3) this.api.turn(d); } this.lastYaw = carH; this.lastCar = this.car;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), mx = fx * f - fz * s, mz = fz * f + fx * s, l = Math.max(1, Math.hypot(mx, mz)), sp = 2.3 * dt / l; this.a += (mx * c.tx + mz * c.tz) * sp; this.b += (-mx * c.tz + mz * c.tx) * sp;
    const [dx, dd] = this.nearDoor(), side = -T.dir, open = T.state === 'dwell' && T.door > 0.8 && dd < 0.6;
    if (open && this.b * side > 1.12) return this.alightPlayer(dx);
    const lim = dd < 0.7 ? 1.12 : 0.62; this.b = clamp(this.b, -lim, lim); const gang = Math.abs(this.a) > 8.6; if (gang) this.b = clamp(this.b, -0.3, 0.3);
    if (this.a > CL / 2) { if (this.car < NC - 1) { this.car++; this.a -= CL; } else this.a = CL / 2; } else if (this.a < -CL / 2) { if (this.car > 0) { this.car--; this.a += CL; } else this.a = -CL / 2; }
    if (this.car === NC - 1) this.a = Math.min(this.a, 8.6); if (this.car === 0) this.a = Math.max(this.a, -8.6);
    c = V.cars[this.car]; P.x = c.x + c.tx * this.a - c.tz * this.b; P.z = c.z + c.tz * this.a + c.tx * this.b; P.y = PY; P.vy = 0; P.heading = yaw; P.speed = 0;
  }
  // kamera: peronda omuz arkası (salonun içinde kalır), trende göz hizası
  camera(cam, yaw, pitch, dt, dist) {
    const P = this.api.player;
    if (this.mode === 'train') {
      const T = this.ride, sh = T.v / VMAX * 0.012, t = performance.now() / 1000, y = P.y + 1.62 + Math.sin(t * 17) * sh, cp = clamp(pitch, -0.9, 0.9);
      cam.position.set(P.x, y, P.z); cam.lookAt(P.x - Math.sin(yaw) * Math.cos(cp), y - Math.sin(cp), P.z - Math.cos(yaw) * Math.cos(cp)); return 68;
    }
    const d = clamp(dist, 2.5, 5), ty = P.y + 1.5, k = this.k; let [u, v] = this.local(k, P.x + Math.sin(yaw) * Math.cos(pitch) * d, P.z + Math.cos(yaw) * Math.cos(pitch) * d);
    let y = clamp(ty + Math.sin(pitch) * d, PY + 0.35, 5.0); u = clamp(u, -HL + 0.6, HL - 0.6);
    const occ = [1, -1].map((q) => { const T = this.tr[q]; return T && Math.abs(T.s - this.st[k].s) < HL + 30; }); v = clamp(v, occ[1] ? -3.5 : -7.1, occ[0] ? 3.5 : 7.1);
    const [x, z] = this.world(k, u, v); if (!this.camOK) { cam.position.set(x, y, z); this.camOK = true; } else { const q = Math.min(1, dt * 14); cam.position.x += (x - cam.position.x) * q; cam.position.y += (y - cam.position.y) * q; cam.position.z += (z - cam.position.z) * q; }
    cam.lookAt(P.x, ty, P.z); return 62;
  }
  // HUD
  hint(touch) {
    const b = touch ? 'BİN' : 'F'; if (this.mode === 'platform') { const o = this.openDoor(7); if (o) return `${b}: trene bin (${this.st[o.T.dir > 0 ? this.st.length - 1 : 0].n} yönü)`; if (Math.abs(this.u) > 27) { const e = this.exitFor(this.k, this.u, this.v); return `${b}: çıkış${e ? ' · ' + e.name : ''}`; } return ''; }
    const T = this.ride; if (T.state === 'dwell' && T.door > 0.6) return `${b}: ${this.st[T.k].n} durağında in`; if (T.state === 'run' && (this.st[T.k].s - T.s) * T.dir > 190) return `${touch ? 'ATLA' : 'Boşluk'}: sonraki durağa hızlı geç`; return '';
  }
  status() {
    if (this.mode === 'platform') { const parts = []; for (const d of [1, -1]) { const T = this.tr[d]; if (!T || T.k !== this.k) continue; parts.push(`${this.st[d > 0 ? this.st.length - 1 : 0].n}: ${T.state === 'dwell' ? 'peronda' : Math.max(1, Math.round(this.eta(T) + T.wait)) + ' sn'}`); } return { k: this.k, to: -1, text: parts.join(' · ') || 'Tren bekleniyor' }; }
    const T = this.ride, D = Math.round(Math.abs(this.st[T.k].s - T.s)); return T.state === 'dwell' ? { k: T.k, to: -1, text: `${this.st[T.k].n} · kapılar ${T.door > 0.6 ? 'açık' : 'kapanıyor'}` } : { k: T.k - T.dir, to: T.k, text: `Sonraki durak: ${this.st[T.k].n} · ${D} m` };
  }
}

const surfMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 });
const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false });
const trainGlass = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
const planeStair = new THREE.PlaneGeometry(3.2, 2.42);
let _stair = null, _m = null;
function mMat() { return _m ??= new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (g) => { g.fillStyle = '#1b4f9c'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#fff'; g.lineWidth = 20; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(28, 100); g.lineTo(28, 30); g.lineTo(64, 74); g.lineTo(100, 30); g.lineTo(100, 100); g.stroke(); }) }); }
function stairMat() {
  return _stair ??= new THREE.MeshBasicMaterial({ map: canvasTex(256, 192, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#d8d2c2'); bg.addColorStop(1, '#8f8a80'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // aşağı inen basamaklar: kaçış noktası altta ortada
    g.fillStyle = '#6f6a62'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.2); g.lineTo(w * 0.34, h * 0.52); g.lineTo(w * 0.34, h * 0.9); g.fill(); g.beginPath(); g.moveTo(w, h); g.lineTo(w, h * 0.2); g.lineTo(w * 0.66, h * 0.52); g.lineTo(w * 0.66, h * 0.9); g.fill();
    g.fillStyle = '#fff3cf'; g.fillRect(w * 0.34, h * 0.5, w * 0.32, h * 0.16);
    for (let i = 0; i < 11; i++) { const t = i / 11, q = 1 - (1 - t) ** 1.7, y = h - q * h * 0.34, x = q * w * 0.34, sh = 190 - t * 95; g.fillStyle = `rgb(${sh},${sh - 6},${sh - 16})`; g.fillRect(x, y - h * 0.045, w - 2 * x, h * 0.05); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y, w - 2 * x, 2); }
    g.strokeStyle = '#e8b32a'; g.lineWidth = 5; for (const s of [0, 1]) { g.beginPath(); g.moveTo(s ? w : 0, h * 0.42); g.lineTo(s ? w * 0.66 : w * 0.34, h * 0.68); g.stroke(); }
  }) });
}
