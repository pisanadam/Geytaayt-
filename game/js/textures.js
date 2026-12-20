// Prosedürel dokular: zemin malzemeleri, cephe atlası, çatı, tabelalar.
import * as THREE from 'three';

// ---------- gürültü ----------
function makeNoise(seed) {
  const p = new Uint8Array(512); const r = mulberry(seed);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const g = (h, x, y) => ((h & 1) ? x : -x) + ((h & 2) ? y : -y);
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  // döşenebilir 2D perlin (periyot P)
  return (x, y, P = 256) => {
    const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y;
    const xi = ((X % P) + P) % P, yi = ((Y % P) + P) % P, xi1 = (xi + 1) % P, yi1 = (yi + 1) % P;
    const aa = p[p[xi] + yi], ab = p[p[xi] + yi1], ba = p[p[xi1] + yi], bb = p[p[xi1] + yi1];
    const u = f(xf), v = f(yf);
    const x1 = g(aa, xf, yf) + u * (g(ba, xf - 1, yf) - g(aa, xf, yf));
    const x2 = g(ab, xf, yf - 1) + u * (g(bb, xf - 1, yf - 1) - g(ab, xf, yf - 1));
    return x1 + v * (x2 - x1);
  };
}
export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const noiseA = makeNoise(7);
function fbm(x, y, oct, P) { const Pi = Math.max(1, Math.round(P)), sc = Pi / P; x *= sc; y *= sc; P = Pi; let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noiseA(x * f, y * f, P * f); a *= 0.5; f *= 2; } return s; }

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
// yükseklik dizisinden normal haritası
function normalFromHeight(hgt, w, h, strength, wrap = true) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  const at = (x, y) => { if (wrap) { x = (x + w) % w; y = (y + h) % h; } else { x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y)); } return hgt[y * w + x]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return tex(c, false);
}
function pixelTex(w, fn, srgb = true) {
  const c = canvas(w), g = c.getContext('2d'), img = g.createImageData(w, w), d = img.data, hgt = new Float32Array(w * w);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const o = fn(x, y), i = (y * w + x) * 4;
    d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = 255; hgt[y * w + x] = o[3] ?? 0;
  }
  g.putImageData(img, 0, 0); return { c, g, hgt, map: null };
}

// ---------- zemin malzemeleri ----------
export function groundTextures(size = 512) {
  const r = mulberry(3);
  // asfalt: agrega, yamalar, çatlaklar
  const asph = pixelTex(size, (x, y) => {
    const n = fbm(x / 64, y / 64, 4, size / 64), m = fbm(x / 9, y / 9, 2, size / 9);
    const sp = r(); let v = 74 + n * 26 + m * 10 + (sp < 0.06 ? 30 : sp > 0.97 ? -22 : 0);
    const patch = fbm(x / 140 + 9, y / 140, 2, size / 140) > 0.18 ? -10 : 0;
    v += patch;
    return [v, v, v * 1.02, (sp < 0.06 ? 0.6 : 0) + m * 0.4 + n * 0.3];
  });
  { // çatlaklar
    const g = asph.g; g.strokeStyle = 'rgba(25,25,25,.55)'; g.lineWidth = 1.2;
    for (let k = 0; k < 7; k++) { let x = r() * size, y = r() * size; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 14; i++) { x += (r() - .5) * 24; y += (r() - .5) * 24; g.lineTo(x, y); } g.stroke(); }
  }
  // kilit taşı (Ankara kaldırımı)
  const B = size / 8;
  const pave = pixelTex(size, (x, y) => {
    const row = Math.floor(y / (B / 2)), off = (row % 2) * B / 2, bx = Math.floor((x + off) / B), lx = (x + off) % B, ly = y % (B / 2);
    const edge = Math.min(lx, B - lx, ly, B / 2 - ly);
    const tone = (bx * 7 + row * 13) % 5;
    const base = tone === 0 ? [150, 112, 100] : tone === 1 ? [128, 125, 120] : [158, 154, 146];
    const n = fbm(x / 20, y / 20, 3, size / 20) * 18 + (r() - .5) * 10;
    const gap = edge < 2.2 ? 0.45 : 1;
    return [(base[0] + n) * gap, (base[1] + n) * gap, (base[2] + n) * gap, edge < 2.2 ? 0 : Math.min(1, edge / 6) + n * 0.01];
  });
  // çim
  const grass = pixelTex(size, (x, y) => {
    const n = fbm(x / 48, y / 48, 4, size / 48), b = r();
    const dry = fbm(x / 120 + 3, y / 120, 2, size / 120);
    return [62 + n * 30 + b * 22 + dry * 50, 96 + n * 34 + b * 30 + dry * 20, 40 + n * 14 + b * 10, b * 0.8 + n * 0.3];
  });
  // kuru bozkır toprağı
  const soil = pixelTex(size, (x, y) => {
    const n = fbm(x / 70, y / 70, 5, size / 70), b = r(), tuft = fbm(x / 6, y / 6, 2, size / 6);
    const g = tuft > 0.12 ? Math.min(1, (tuft - 0.12) * 6) : 0, dry = fbm(x / 90 + 5, y / 90, 3, size / 90);
    // Ankara bozkırı: kuru sarı ot öbekleri + açık kahve toprak
    const sr = 146 + n * 36 + b * 16, sg = 128 + n * 30 + b * 12, sb = 96 + n * 20 + b * 8;
    const gr = 150 + dry * 40 + b * 20, gg = 136 + dry * 30 + b * 16, gb = 78 + b * 10;
    return [sr * (1 - g) + gr * g, sg * (1 - g) + gg * g, sb * (1 - g) + gb * g, n * 0.4 + b * 0.25 + g * 0.6];
  });
  const out = {};
  for (const [k, t, s] of [['asph', asph, 1.4], ['pave', pave, 2.2], ['grass', grass, 1.5], ['soil', soil, 1.0]]) {
    out[k] = tex(t.c); out[k + 'N'] = normalFromHeight(t.hgt, size, size, s);
  }
  return out;
}

// ---------- cephe atlası ----------
// 8 sütun x 8 satır hücre. Satır = stil, sütun = hücre tipi.
// Sütunlar: 0 pencere, 1 balkon kapısı, 2 düz duvar, 3 zemin kat pencere, 4 dükkan camı, 5 dükkan kepenk/kapı, 6 apartman girişi, 7 parapet
// Stiller: 0 klasik apartman, 1 yeni apartman, 2 eski apartman, 3 gecekondu, 4 cam ticari, 5 sanayi, 6 okul/kamu, 7 cami
export const FACADE = { cols: 8, rows: 8, STYLE: { r0: 0, r1: 1, r2: 2, g: 3, c: 4, i: 5, s: 6, m: 7 } };
export function facadeAtlas(cell = 256) {
  const N = 8, W = cell * N;
  const col = canvas(W), cg = col.getContext('2d');           // renk
  const prop = canvas(W), pg = prop.getContext('2d');         // R: boya maskesi, G: pürüzlülük, B: gece ışığı
  const hgt = canvas(W), hg = hgt.getContext('2d');           // yükseklik (normal için)
  const r = mulberry(11);
  const C = cell / 256; // ölçek
  cg.fillStyle = '#fff'; cg.fillRect(0, 0, W, W);
  pg.fillStyle = 'rgb(255,235,0)'; pg.fillRect(0, 0, W, W);
  hg.fillStyle = 'rgb(128,128,128)'; hg.fillRect(0, 0, W, W);
  const box = (cx, cy, x, y, w, h, color, p, ht) => {
    const X = cx * cell + x * C, Y = cy * cell + y * C;
    if (color) { cg.fillStyle = color; cg.fillRect(X, Y, w * C, h * C); }
    if (p) { pg.fillStyle = p; pg.fillRect(X, Y, w * C, h * C); }
    if (ht !== undefined) { hg.fillStyle = `rgb(${ht},${ht},${ht})`; hg.fillRect(X, Y, w * C, h * C); }
  };
  // sıva dokusu (boyanabilir: R=255)
  for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++) {
    for (let i = 0; i < 900; i++) {
      const v = 225 + r() * 30; cg.fillStyle = `rgb(${v},${v},${v})`;
      cg.fillRect(cx * cell + r() * cell, cy * cell + r() * cell, 2 * C, 2 * C);
    }
    // kat silmesi
    if (cy !== 4) { box(cx, cy, 0, 240, 256, 16, '#e6e2da', 'rgb(200,220,0)', 150); box(cx, cy, 0, 238, 256, 2, '#b9b4aa', null, 140); }
    // kir izi (eski binalar)
    if (cy === 2 || cy === 3) { const gr = cg.createLinearGradient(0, cy * cell + 150 * C, 0, cy * cell + cell); gr.addColorStop(0, 'rgba(90,80,70,0)'); gr.addColorStop(1, 'rgba(90,80,70,.18)'); cg.fillStyle = gr; cg.fillRect(cx * cell, cy * cell, cell, cell); }
  }
  const glass = (cx, cy, x, y, w, h, curtain, lit = 255) => {
    const X = cx * cell + x * C, Y = cy * cell + y * C;
    const gr = cg.createLinearGradient(X, Y, X + w * C * 0.3, Y + h * C);
    gr.addColorStop(0, '#5d6d78'); gr.addColorStop(0.5, '#2c3742'); gr.addColorStop(1, '#1d242b');
    cg.fillStyle = gr; cg.fillRect(X, Y, w * C, h * C);
    if (curtain) { // tül perde
      cg.fillStyle = curtain; cg.globalAlpha = 0.55;
      for (let i = 0; i < w; i += 6) cg.fillRect(X + i * C, Y, 4 * C, h * C * (0.7 + r() * 0.3));
      cg.globalAlpha = 1;
    }
    pg.fillStyle = `rgb(0,18,${lit})`; pg.fillRect(X, Y, w * C, h * C);
    hg.fillStyle = 'rgb(70,70,70)'; hg.fillRect(X, Y, w * C, h * C);
  };
  const frame = (cx, cy, x, y, w, h, fw = 7, color = '#f2f2ef', mull = true) => {
    box(cx, cy, x - fw, y - fw, w + fw * 2, h + fw * 2, color, 'rgb(0,120,0)', 120);
    glass(cx, cy, x, y, w, h, r() < 0.6 ? pick(r, ['#f4efe6', '#e8dcc8', '#f0f0f0', '#d8c8b0']) : null);
    if (mull) box(cx, cy, x + w / 2 - 3, y, 6, h, color, 'rgb(0,120,0)', 110);
  };
  const shutterBox = (cx, cy, x, y, w) => box(cx, cy, x - 9, y - 24, w + 18, 16, '#ecebe6', 'rgb(0,140,0)', 160);
  const sill = (cx, cy, x, y, w) => box(cx, cy, x - 12, y, w + 24, 8, '#d9d3c7', 'rgb(0,200,0)', 190);

  for (let s = 0; s < 8; s++) {
    // --- 0: pencere
    if (s <= 2) {
      const ww = s === 1 ? 150 : s === 2 ? 96 : 120, wh = s === 1 ? 150 : s === 2 ? 128 : 136, x = (256 - ww) / 2, y = s === 1 ? 50 : 62;
      if (s !== 1) shutterBox(0, s, x, y, ww);
      frame(0, s, x, y, ww, wh, s === 2 ? 9 : 7, s === 2 ? '#e8e4d8' : '#f4f4f1');
      sill(0, s, x, y + wh + 7, ww);
      // balkon kapısı (balkon geometrisi önüne gelir)
      const dw = 96, dh = 196, dx = 30;
      frame(1, s, dx, 34, dw, dh, 7, '#f4f4f1', false);
      frame(1, s, 152, 66, 72, 110, 7);
      box(2, s, 0, 0, 0, 0);
      // zemin kat pencere + demir parmaklık
      frame(3, s, 70, 70, 116, 120, 7);
      cg.fillStyle = '#2b2b2b'; for (let i = 0; i < 6; i++) cg.fillRect(3 * cell + (74 + i * 22) * C, s * cell + 66 * C, 3 * C, 128 * C);
    } else if (s === 3) { // gecekondu: küçük pencere
      frame(0, s, 84, 80, 88, 96, 6, '#d8d0c0');
      frame(1, s, 40, 50, 80, 180, 6, '#7a5a3a', false);
      frame(3, s, 84, 80, 88, 96, 6, '#d8d0c0');
      frame(4, s, 84, 80, 88, 96, 6, '#d8d0c0');
    } else if (s === 4) { // cam giydirme
      for (const cxx of [0, 1, 2, 3, 6]) {
        glass(cxx, s, 0, 0, 256, 256, null, cxx === 2 ? 0 : 255);
        box(cxx, s, 0, 0, 256, 10, '#9aa3a8', 'rgb(0,60,0)', 150); box(cxx, s, 0, 0, 8, 256, '#9aa3a8', 'rgb(0,60,0)', 150);
        box(cxx, s, 124, 0, 6, 256, '#8a9398', 'rgb(0,60,0)', 140);
      }
    } else if (s === 5) { // sanayi: trapez sac
      for (const cxx of [0, 1, 2, 3, 6]) {
        for (let i = 0; i < 256; i += 16) { box(cxx, s, i, 0, 8, 256, '#d7d9d8', null, 170); box(cxx, s, i + 8, 0, 8, 256, '#c4c6c5', null, 110); }
        pg.fillStyle = 'rgb(255,150,0)'; pg.fillRect(cxx * cell, s * cell, cell, cell);
      }
      frame(0, s, 30, 40, 196, 46, 5, '#9aa', false);
      box(5, s, 20, 40, 216, 216, '#8b9096', 'rgb(0,120,0)', 120);
      for (let i = 0; i < 20; i++) box(5, s, 20, 44 + i * 10.6, 216, 2, '#6c7076', null, 90);
    } else if (s === 6) { // okul/kamu: bant pencere
      frame(0, s, 20, 70, 216, 120, 6, '#e8e8e8');
      frame(1, s, 20, 70, 216, 120, 6, '#e8e8e8');
      frame(3, s, 20, 70, 216, 120, 6, '#e8e8e8');
    } else if (s === 7) { // cami: kemerli pencere
      for (const cxx of [0, 1, 3]) {
        const X = cxx * cell, Y = s * cell;
        cg.fillStyle = '#ddd6c8'; cg.beginPath(); cg.moveTo(X + 76 * C, Y + 220 * C); cg.lineTo(X + 76 * C, Y + 110 * C); cg.arc(X + 128 * C, Y + 110 * C, 52 * C, Math.PI, 0); cg.lineTo(X + 180 * C, Y + 220 * C); cg.fill();
        cg.fillStyle = '#2c3a48'; cg.beginPath(); cg.moveTo(X + 86 * C, Y + 212 * C); cg.lineTo(X + 86 * C, Y + 112 * C); cg.arc(X + 128 * C, Y + 112 * C, 42 * C, Math.PI, 0); cg.lineTo(X + 170 * C, Y + 212 * C); cg.fill();
        pg.fillStyle = 'rgb(0,30,200)'; pg.fillRect(X + 86 * C, Y + 80 * C, 84 * C, 132 * C);
      }
    }
    if (s <= 2 || s === 6) {
      // dükkan camı (vitrin) + tente yeri
      glass(4, s, 8, 40, 240, 200, null, 255);
      box(4, s, 0, 30, 256, 12, '#3a3a3a', 'rgb(0,80,0)', 160); box(4, s, 0, 30, 8, 226, '#3a3a3a', 'rgb(0,80,0)', 160);
      box(4, s, 124, 40, 6, 200, '#3a3a3a', 'rgb(0,80,0)', 150);
      // kepenk
      box(5, s, 0, 30, 256, 226, '#9a9c9e', 'rgb(0,90,0)', 140);
      for (let i = 0; i < 40; i++) box(5, s, 0, 34 + i * 5.6, 256, 1.5, '#7d7f81', null, 110);
      box(5, s, 0, 30, 256, 12, '#3a3a3a', 'rgb(0,80,0)', 160);
      // apartman girişi
      box(6, s, 60, 30, 136, 226, '#c9c3b6', 'rgb(0,120,0)', 170);
      glass(6, s, 76, 60, 104, 196, null, 255);
      box(6, s, 126, 60, 4, 196, '#5a4a3a', null, 120);
      box(6, s, 50, 20, 156, 14, '#8a8478', 'rgb(0,100,0)', 200);
    }
    // parapet (düz)
    box(7, s, 0, 0, 256, 256, null, null);
  }
  const t = { color: tex(col), prop: tex(prop, false), normal: null };
  // normal: yükseklik kanvasından
  const hd = hg.getImageData(0, 0, W, W).data, hh = new Float32Array(W * W);
  for (let i = 0; i < W * W; i++) hh[i] = hd[i * 4] / 255;
  t.normal = normalFromHeight(hh, W, W, 6 * (256 / cell), false);
  for (const k of ['color', 'prop', 'normal']) { t[k].wrapS = t[k].wrapT = THREE.ClampToEdgeWrapping; }
  return t;
}
function pick(r, a) { return a[Math.floor(r() * a.length)]; }

// ---------- çatı ----------
export function roofTextures(size = 256) {
  // kiremit
  const tile = pixelTex(size, (x, y) => {
    const rowH = size / 8, row = Math.floor(y / rowH), ly = (y % rowH) / rowH;
    const colW = size / 10, off = (row % 2) * colW / 2, lx = ((x + off) % colW) / colW;
    const curve = Math.sin(lx * Math.PI);
    const shade = 0.55 + 0.45 * curve * (1 - ly * 0.6);
    const n = fbm(x / 30, y / 30, 3, size / 30) * 25;
    const var_ = ((Math.floor((x + off) / colW) * 31 + row * 17) % 7) * 5;
    return [(150 + n + var_) * shade, (72 + n * 0.5) * shade, (50 + n * 0.3) * shade, curve * (1 - ly * 0.5)];
  });
  // düz beton çatı (su yalıtımı + leke)
  const flat = pixelTex(size, (x, y) => {
    const n = fbm(x / 40, y / 40, 5, size / 40), b = Math.random();
    const v = 150 + n * 40 + b * 12; return [v, v * 0.98, v * 0.95, n * 0.5 + b * 0.2];
  });
  return { tile: tex(tile.c), tileN: normalFromHeight(tile.hgt, size, size, 3), flat: tex(flat.c), flatN: normalFromHeight(flat.hgt, size, size, 1.5) };
}

// ---------- metin ----------
export function textCanvas(text, { w = 512, h = 128, bg = '#222', fg = '#fff', font = '800 80px system-ui, sans-serif', border, sub, subColor } = {}) {
  const c = canvas(w, h), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, shade(bg, 18)); gr.addColorStop(1, shade(bg, -14));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = h * 0.08; g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = parseInt(font.match(/(\d+)px/)[1]); g.font = font;
  while (g.measureText(text).width > w * 0.88 && size > 12) { size -= 3; g.font = font.replace(/\d+px/, size + 'px'); }
  g.fillText(text, w / 2, sub ? h * 0.42 : h / 2 + h * 0.04);
  if (sub) { g.font = `700 ${Math.round(h * 0.18)}px system-ui, sans-serif`; g.fillStyle = subColor || fg; g.fillText(sub, w / 2, h * 0.8); }
  return c;
}
function shade(hex, amt) {
  const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt / 255))); return '#' + c.getHexString();
}
export function canvasTex(c, srgb = true) { const t = tex(c, srgb, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }

// Mahalle esnafı tabela atlası (jenerik)
export const SHOP_WORDS = ['BAKKAL', 'BERBER', 'KUAFÖR', 'EMLAK', 'TEKEL', 'KASAP', 'FIRIN', 'OTO YEDEK', 'TERZİ', 'BÜFE', 'KIRTASİYE', 'PİDECİ',
  'DÖNER', 'ECZANE', 'ÇİÇEKÇİ', 'NALBUR', 'MANAV', 'KUYUMCU', 'OPTİK', 'ELEKTRİK', 'HIRDAVAT', 'TATLICI', 'KÖFTECİ', 'ÇAY OCAĞI',
  'İNTERNET KAFE', 'KURU TEMİZLEME', 'MOBİLYA', 'ZÜCCACİYE', 'TELEFONCU', 'LOKANTA', 'KUAFÖR', 'MARKET'];
const SHOP_COLORS = [['#b3121b', '#fff'], ['#0d4a8f', '#fff'], ['#1e7a3c', '#fff'], ['#f2c218', '#1a1a1a'], ['#222', '#ffd84a'], ['#6a1b9a', '#fff'],
  ['#e8e8e8', '#b3121b'], ['#ff7a1a', '#fff'], ['#0a7c86', '#fff'], ['#5d4037', '#ffe9b0']];
export function shopSignAtlas() {
  const cols = 4, rows = 8, w = 512, h = 128, c = canvas(w * cols, h * rows), g = c.getContext('2d');
  const r = mulberry(5);
  for (let i = 0; i < cols * rows; i++) {
    const word = SHOP_WORDS[i % SHOP_WORDS.length], cc = SHOP_COLORS[Math.floor(r() * SHOP_COLORS.length)];
    const pre = r() < 0.5 ? pick(r, ['YILDIZ ', 'ÖZ ', 'KARDEŞLER ', 'GÜVEN ', 'DOSTLAR ', 'YENİ ', 'ŞAHİN ', 'AKSOY ', 'NUR ', 'KEÇİÖREN ']) : '';
    const one = textCanvas(word === 'ECZANE' ? 'E  ECZANE' : pre + word, { w, h, bg: word === 'ECZANE' ? '#ffffff' : cc[0], fg: word === 'ECZANE' ? '#d4101e' : cc[1] });
    g.drawImage(one, (i % cols) * w, Math.floor(i / cols) * h);
  }
  return { tex: canvasTex(c), cols, rows };
}
