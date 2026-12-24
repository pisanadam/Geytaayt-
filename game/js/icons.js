// Görev/yer simgeleri: haritalar, 3B işaretler ve ekran okları aynı çizimi kullanır (yazı tipi ya da emoji gerekmez).
import * as THREE from 'three';

export const KIND = {
  teslimat: { c: '#ffd23a', t: 'Teslimat' },
  taksi: { c: '#45b6ff', t: 'Taksi işi' },
  yaris: { c: '#ff6a52', t: 'Yarış' },
  topla: { c: '#6fdc74', t: 'Toplama' },
  metro: { c: '#c48bff', t: 'Metro işi' },
  gps: { c: '#ffffff', t: 'GPS' },
  hedef: { c: '#ffd23a', t: 'Hedef' },
  durak: { c: '#1f63c9', t: 'Metro' },
  market: { c: '#7fd07a', t: 'Market' }, firin: { c: '#e8b06a', t: 'Fırın' }, lokanta: { c: '#ff9a52', t: 'Lokanta' }, kafe: { c: '#d9a06a', t: 'Kafe' }, eczane: { c: '#ff6b6b', t: 'Eczane' }, giyim: { c: '#ff8fc4', t: 'Giyim' }, kuafor: { c: '#c7a2ff', t: 'Kuaför' }, kuyumcu: { c: '#7fe3f0', t: 'Kuyumcu' }, banka: { c: '#8fd98f', t: 'Banka' }, atm: { c: '#8fd98f', t: 'ATM' },
  av: { c: '#ff5a4a', t: 'Av bayii' }, oto: { c: '#ffb13a', t: 'Oto tamir' }, galeri: { c: '#5ac8ff', t: 'Oto galeri' }, ev: { c: '#59d07c', t: 'Ev' }, isyeri: { c: '#b7e05a', t: 'İş yeri' }, heli: { c: '#5ac8ff', t: 'Helikopter' }, boncuk: { c: '#2d7ff0', t: 'Nazar boncuğu' }, olay: { c: '#ff8a5a', t: 'Olay' }, rampa: { c: '#ffb020', t: 'Dublör rampası' }, salon: { c: '#8fe0c0', t: 'Spor salonu' }, sinema: { c: '#d59bff', t: 'Sinema' },
  kadir: { c: '#6db7ff', t: 'Hikâye: Kadir', L: 'K' }, sule: { c: '#ffb0e0', t: 'Hikâye: Şule', L: 'Ş' }, rifat: { c: '#ffd07a', t: 'Hikâye: Rıfat', L: 'R' },
};

// 24×24 çizgi simgeler
const GL = {
  rampa: 'M4.5 17.5h15v-8zM8 10.5l3-3M11 7.5v3M11 7.5H8', salon: 'M4.5 12h15M7 8.500v7M9.300 7v10M17 8.500v7M14.700 7v10', sinema: 'M5 8.500h9v8H5zM14 11l5-2.500v8L14 14', 
  market: 'M4.5 6.5h2l2 8.5h7.5l1.8-6H7.6M9.6 18.3v.1M15.4 18.3v.1', firin: 'M6 13.5q0-5 6-5t6 5v3H6zM9.5 9v3M12 8.5v3.5M14.5 9v3', lokanta: 'M8 6v5M6 6v3q0 2 2 2t2-2V6M8 11v7M15.5 18v-5M15.5 13q-2-1-1.6-4.500 .4-2.500 1.600-2.500z', kafe: 'M6.500 9.500h9v4.500q0 3-3 3h-3q-3 0-3-3zM15.500 11h1q1.500 0 1.500 1.500t-1.500 1.500h-1M9.500 5.500v1.600M12.500 5.500v1.600', eczane: 'M12 6.500v11M6.500 12h11', giyim: 'M9 6.500l-4 2.500 1.500 3L8 11.300V17.500h8v-6.200l1.500 .7L19 9l-4-2.500q-3 2.500-6 0z', kuafor: 'M7 6l8.500 9.500M17 6L8.500 15.500M7.500 15a1.800 1.800 0 1 0 .1 0M16.500 15a1.800 1.800 0 1 0 .1 0', kuyumcu: 'M8 7h8l3 3.500-7 7.500-7-7.500zM5 10.500h14M12 18l-2.500-7.500L11 7M12 18l2.500-7.500L13 7',
  banka: 'M9.500 6v11.500q6 0 6.500-5.500M7 11.500l6-2.500M7 14l6-2.500', atm: 'M9.500 6v11.500q6 0 6.500-5.500M7 11.500l6-2.500M7 14l6-2.500', av: 'M5.500 9h12v3h-6l-.8 2.500H9L7.800 17.500H5l1.200-5H5.500z', oto: 'M15.500 6.200a3.600 3.600 0 0 0-3.600 4.600L6.200 16.500l1.500 1.500 5.700-5.700a3.600 3.600 0 0 0 4.500-4.600l-2.200 2.200-1.900-1.900z', galeri: 'M5.500 15.500v-3l1.800-3.800h9.400l1.800 3.800v3zM5.500 12.500h13M8 17.200v-1.700M16 17.200v-1.700', ev: 'M5 12l7-6 7 6M7 10.500V17.500h10v-7M10.500 17.500v-4h3v4', isyeri: 'M5.500 9h13v8h-13zM9.500 9V7h5v2M5.500 12.500h13', heli: 'M8 7v10M16 7v10M8 12h8', boncuk: 'M12 6.500a5.500 5.500 0 1 0 .1 0M12 10.200a1.800 1.800 0 1 0 .1 0', olay: 'M12 6v7.500M12 17v.200',
};
// (x,y) merkezli, r yarıçaplı rozet
export function drawIcon(g, kind, x, y, r) {
  const K = KIND[kind] || KIND.hedef;
  g.save(); g.translate(x, y); g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  if (kind === 'durak') { const q = r * 0.92, c = r * 0.32; g.moveTo(-q + c, -q); g.arcTo(q, -q, q, q, c); g.arcTo(q, q, -q, q, c); g.arcTo(-q, q, -q, -q, c); g.arcTo(-q, -q, q, -q, c); g.closePath(); }
  else g.arc(0, 0, r, 0, 7);
  g.fillStyle = K.c; g.fill(); g.lineWidth = r * 0.17; g.strokeStyle = '#10131a'; g.stroke();
  const ink = kind === 'durak' ? '#fff' : '#10131a';
  g.fillStyle = g.strokeStyle = ink; g.lineWidth = r * 0.15;
  const s = r;
  if (kind === 'durak' || kind === 'metro') { // M
    g.lineWidth = r * 0.24; g.lineCap = 'butt'; g.lineJoin = 'miter';
    g.beginPath(); g.moveTo(-s * 0.48, s * 0.46); g.lineTo(-s * 0.48, -s * 0.36); g.lineTo(0, s * 0.2); g.lineTo(s * 0.48, -s * 0.36); g.lineTo(s * 0.48, s * 0.46); g.stroke();
  } else if (kind === 'taksi') { // araba
    g.beginPath(); g.moveTo(-s * 0.62, s * 0.24); g.lineTo(-s * 0.62, -s * 0.04); g.lineTo(-s * 0.38, -s * 0.1); g.lineTo(-s * 0.22, -s * 0.42); g.lineTo(s * 0.24, -s * 0.42); g.lineTo(s * 0.42, -s * 0.1); g.lineTo(s * 0.62, -s * 0.02); g.lineTo(s * 0.62, s * 0.24); g.closePath(); g.fill();
    for (const k of [-0.34, 0.34]) { g.beginPath(); g.arc(s * k, s * 0.28, s * 0.17, 0, 7); g.fill(); }
    g.fillStyle = K.c; g.fillRect(-s * 0.2, -s * 0.31, s * 0.17, s * 0.18); g.fillRect(s * 0.04, -s * 0.31, s * 0.17, s * 0.18);
  } else if (kind === 'yaris') { // damalı bayrak
    g.fillRect(-s * 0.5, -s * 0.52, s * 0.11, s * 1.08);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? '#fff' : ink; g.fillRect(-s * 0.39 + i * s * 0.23, -s * 0.52 + j * s * 0.21, s * 0.235, s * 0.215); }
  } else if (kind === 'topla') { // simit
    g.lineWidth = r * 0.27; g.beginPath(); g.arc(0, 0, s * 0.4, 0, 7); g.stroke();
  } else if (kind === 'teslimat') { // koli
    g.beginPath(); g.rect(-s * 0.46, -s * 0.36, s * 0.92, s * 0.78); g.stroke();
    g.beginPath(); g.moveTo(-s * 0.46, -s * 0.08); g.lineTo(s * 0.46, -s * 0.08); g.moveTo(0, -s * 0.36); g.lineTo(0, -s * 0.08); g.stroke();
  } else if (K.L) { g.font = `900 ${s * 1.25}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(K.L, 0, s * 0.07);
  } else if (GL[kind]) { const q = s / 12; g.scale(q, q); g.translate(-12, -12); g.lineWidth = 2.1; const p = new Path2D(GL[kind]); g.stroke(p);
  } else { // hedef
    g.beginPath(); g.arc(0, 0, s * 0.34, 0, 7); g.fill();
  }
  g.restore();
}

const texCache = new Map(), urlCache = new Map();
function iconCanvas(kind, size) { const c = document.createElement('canvas'); c.width = c.height = size; drawIcon(c.getContext('2d'), kind, size / 2, size / 2, size * 0.44); return c; }
export function iconTexture(kind) {
  let t = texCache.get(kind);
  if (!t) { t = new THREE.CanvasTexture(iconCanvas(kind, 128)); t.colorSpace = THREE.SRGBColorSpace; texCache.set(kind, t); }
  return t;
}
export function iconURL(kind) { let u = urlCache.get(kind); if (!u) urlCache.set(kind, u = iconCanvas(kind, 72).toDataURL()); return u; }
export function iconSprite(kind, size = 1.5) {
  const m = new THREE.SpriteMaterial({ map: iconTexture(kind), transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
}
