// Kayıtlı konuşmalar: data/sesler.mp3 art arda dizilmiş küçük kayıtlardan oluşur, data/sesler.json hangisinin nerede olduğunu söyler.
// Yalnız çalınacak parça çözülür; son çalınanlar bellekte tutulur. Kaydı olmayan sözü eski sentez sesi (voice.js) okur.
import { ALT } from './lines.js';

const HZ = 50; // ağız hareketi örneği / saniye
export class Voices {
  constructor(low) { this.idx = null; this.bytes = null; this.keep = low ? 26 : 80; this.cache = new Map(); this.sec = 0; this.job = null; }
  get ready() { return !!this.idx; }
  load() {
    return this.job ??= (async () => {
      try { const [i, b] = await Promise.all([fetch('data/sesler.json').then((r) => (r.ok ? r.json() : null)), fetch('data/sesler.mp3').then((r) => (r.ok ? r.arrayBuffer() : null))]); if (i && b) { this.bytes = b; this.idx = i; } } catch { /* ses paketi yoksa sentez sesi kullanılır */ }
      return this.ready;
    })();
  }
  has(act, text) { return !!this.idx?.[act]?.[text]; }
  // bütün parçaları okuyan ses: önce kişinin kendisi, sonra benzeri
  cast(act, parts) { for (let a = act, i = 0; a && i < 3; a = ALT[a], i++) if (parts.every((t) => this.has(a, t))) return a; return null; }
  len(act, parts) { let s = 0; for (const t of parts) s += this.idx[act][t][2] / 1000; return s; }
  // çözülmüş kayıt: { b: AudioBuffer, m: ağız açıklığı }
  get(ctx, act, text) {
    const k = act + '|' + text; let e = this.cache.get(k); if (e) { this.cache.delete(k); this.cache.set(k, e); return e.p; }
    const r = this.idx?.[act]?.[text]; if (!r) return Promise.resolve(null);
    e = { s: r[2] / 1000, p: null }; e.p = decode(ctx, this.bytes.slice(r[0], r[0] + r[1])).then((b) => ({ b, m: mouth(b) })).catch(() => { this.cache.delete(k); return null; }); this.cache.set(k, e); this.sec += e.s;
    for (const [q, o] of this.cache) { if (this.sec <= this.keep || q === k) break; this.cache.delete(q); this.sec -= o.s; }
    return e.p;
  }
  // kalabalık uğultusu: kayıt dairesel karıştırılıp başına ve sonuna pay eklendi; ortası kesintisiz döner
  async loop(ctx, name) {
    const r = this.idx?._?.[name]; if (!r) return null; const b = await decode(ctx, this.bytes.slice(r[0], r[0] + r[1])).catch(() => null); if (!b) return null;
    const sr = b.sampleRate, n = Math.floor(r[3] * sr), at = Math.floor(0.5 * sr); if (b.length < at + n) return null; const o = ctx.createBuffer(1, n, sr); o.getChannelData(0).set(b.getChannelData(0).subarray(at, at + n)); return o;
  }
}
const decode = (ctx, a) => new Promise((ok, no) => { const p = ctx.decodeAudioData(a, ok, no); p?.catch?.(no); });
function mouth(b) {
  const d = b.getChannelData(0), h = Math.floor(b.sampleRate / HZ), n = Math.ceil(d.length / h), m = new Float32Array(n); let top = 0;
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i * h, e = Math.min(d.length, j + h); j < e; j += 3) { s += d[j] * d[j]; c++; } m[i] = Math.sqrt(s / Math.max(1, c)); if (m[i] > top) top = m[i]; }
  for (let i = 0, p = 0; i < n; i++) { const v = Math.min(1, Math.max(0, m[i] / (top || 1) - 0.06) * 1.7); p += (v - p) * (v > p ? 0.75 : 0.45); m[i] = p; } return m;
}
export const mouthAt = (m, t) => m[Math.floor(t * HZ)] || 0;
// ekranda görünen metin: "Beyaz araba," + "Sağa çek!" → "Beyaz araba, sağa çek!"
export const joinLine = (p) => (Array.isArray(p) ? p.reduce((a, t) => a + ' ' + (a.endsWith(',') ? t[0].toLocaleLowerCase('tr') + t.slice(1) : t)) : p);
