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
