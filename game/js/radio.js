// Araba radyosu: altı müzik istasyonu (şarkılar music.js'de üretilir) ve bir sohbet istasyonu (mahallelinin kayıtlı sesleri).
import { REPLY } from './lines.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const STATIONS = [
  { id: 'oyun', t: 'Angara Oyun FM', s: ['Yokuşun Başında Zil Çaldım', 'Dutluk Halayı', 'Kaşık Havası No. 6', 'Geçiören Zilleri', 'Misketin Kuzeni'] },
  { id: 'damar', t: 'Damar 06', s: ['Metroda Kaldı Gönlüm', 'Yağmur Aidatı', 'Son Dolmuş Gitti', 'Sen Yokuşsun Ben Freni Patlak', 'Kombi Bile Üşür'] },
  { id: 'rap', t: 'Radyo Beton', s: ['Rakım 950', 'Apartman Boşluğu', 'Site Yönetimi', 'Kırmızıda Bekle', 'Beton Bahçe'] },
  { id: 'turku', t: 'Bozkırın Sesi', s: ['Bağlar Bozulur', 'Kale Yolu Taşlı', 'Aktepe Üstü Duman', 'Bir Çay Söyle', 'Çubuk Çayı Ağır Akar'] },
  { id: 'gece', t: 'Gece Vardiyası', s: ['03.40', 'Neon Eczane', 'Boş Otoban', 'Son Metro', 'Şehir Uyumaz'] },
  { id: 'lofi', t: 'Çay Molası', s: ['Buğulu Cam', 'İkinci Bardak', 'Balkonda Pazar', 'Kedi Uykusu', 'Ders Notları'] },
  { id: 'sohbet', t: 'Geçiören Sohbet 101,6', s: ['Mahalleden canlı yayın'] },
];
const TASTE = { taxi: 1, van: 0, bus: 3, sport: 4, suv: 2, pickup: 0, moto: 5, hatch: 2 };
export class Radio {
  constructor(G) { this.G = G; this.i = -1; this.v = null; this.tok = 0; this.src = null; this.vol = Number.isFinite(G.saved.radyo) ? G.saved.radyo : 0.7; this.n = STATIONS.map(() => 1 + Math.floor(Math.random() * 50)); this.next1 = null; G.saves.push((o) => { o.radyo = this.vol; }); }
  start(v) { this.v = v; if (v.type === 'heli') return; const i = v.radio ?? (v.lamps ? -1 : Math.random() < 0.55 ? TASTE[v.type] ?? Math.floor(Math.random() * 7) : Math.floor(Math.random() * 7)); clearTimeout(this.wt); this.wt = setTimeout(() => { if (this.v === v) this.tune(i, true); }, 900); }
  stop() { this.v = null; clearTimeout(this.wt); this.cut(); }
  cut() { this.tok++; const s = this.src; this.src = null; if (s) { const c = this.G.snd.ctx; s.g.gain.setTargetAtTime(0, c.currentTime, 0.06); try { s.s.stop(c.currentTime + 0.3); } catch { /* zaten durdu */ } } clearTimeout(this.talkT); }
  next(d = 1) { const v = this.v; if (!v || v.type === 'heli') return; const n = STATIONS.length + 1; this.tune((this.i + 1 + d + n) % n - 1); }
  setVol(v) { this.vol = v; if (this.src) this.src.g.gain.setTargetAtTime(this.gain(), this.G.snd.ctx.currentTime, 0.05); }
  gain() { return this.vol * 0.62; }
  async tune(i, mid) {
    this.cut(); this.i = i; if (this.v) this.v.radio = i; const S = STATIONS[i], ui = this.G.ui, snd = this.G.snd; if (!S) { if (!mid) ui.station('Radyo kapalı'); return; } if (this.vol <= 0) return; const tok = this.tok; ui.station(S.t, S.id === 'sohbet' ? S.s[0] : S.s[this.n[i] % S.s.length]); if (!snd.on) return; snd.ui('telsiz', 0.25);
    if (S.id === 'sohbet') { this.talkT = setTimeout(() => this.talk(tok), 700); return; }
    const a = await this.get(S.id, this.n[i]); if (tok !== this.tok || !a || !this.v) return; this.play(a, i, tok, mid ? Math.random() * 0.6 : 0);
  }
  // hazırlanmış sıradaki şarkı varsa onu kullan
  async get(id, n) { const k = id + n; if (this.next1?.k === k) { const p = this.next1.p; this.next1 = null; return p; } return this.G.snd.song(id, n); }
  play(b, i, tok, off) {
    const snd = this.G.snd, c = snd.ctx; if (!c) return; const s = c.createBufferSource(), g = c.createGain(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(); s.buffer = b; hp.type = 'highpass'; hp.frequency.value = 70; lp.type = 'lowpass'; lp.frequency.value = 8200; g.gain.value = 0; s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(snd.bus.radio); g.gain.setTargetAtTime(this.gain(), c.currentTime, 0.15); s.start(0, off * b.duration); this.src = { s, g };
    const S = STATIONS[i], n = this.n[i] + 1; setTimeout(() => { if (tok === this.tok) this.next1 = { k: S.id + n, p: snd.song(S.id, n) }; }, 9000);
    s.onended = async () => { if (tok !== this.tok || !this.v) return; this.n[i] = n; const a = await this.get(S.id, n); if (tok === this.tok && a && this.v) { this.G.ui.station(S.t, S.s[n % S.s.length]); this.play(a, i, tok, 0); } };
  }
  // sohbet: bir söz ve yanındakinin karşılığı; kayıt yoksa sentez sesi
  async talk(tok) {
    if (tok !== this.tok || !this.v) return; const { snd, LINES } = this.G, vx = snd.vox, c = snd.ctx, L = [...LINES.chat, ...LINES.tea], a = pick(L), r = pick(REPLY.get(a) || ['Vallahi haklısın.']); if (!snd.on || !vx.ready) { this.talkT = setTimeout(() => this.talk(tok), 1500); return; }
    const acts = Object.keys(vx.idx).filter((k) => k.length < 4 && !['_', 'a', 'k1', 'k2'].includes(k)), p1 = pick(acts.filter((k) => vx.has(k, a)).concat()), p2 = pick(acts.filter((k) => k !== p1 && vx.has(k, r)).concat()); let at = c.currentTime + 0.1; const out = [];
    for (const [k, t] of [[p1, a], [p2, r]]) { if (!k) continue; const q = await vx.get(c, k, t); if (q) out.push(q.b); } if (tok !== this.tok || !this.v) return;
    const g = c.createGain(); g.gain.value = this.gain() * 1.5; const hp = c.createBiquadFilter(), lp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220; lp.type = 'lowpass'; lp.frequency.value = 5200; hp.connect(lp); lp.connect(g); g.connect(snd.bus.radio); let last = null; for (const b of out) { const s = c.createBufferSource(); s.buffer = b; s.connect(hp); s.start(at); at += b.duration + 0.35; last = s; } if (last) this.src = { s: last, g };
    this.talkT = setTimeout(() => this.talk(tok), Math.max(1, at - c.currentTime + 0.5 + Math.random()) * 1000);
  }
}
