// Ses motoru: synth.js/voice.js'in ürettiği sesleri konuma, hıza ve duruma göre çalar.
// Dinleyici kameradır; uzak sesler kısılır, boğuklaşır ve sağa/sola kayar. Yalnız konuşmalar kayıtlıdır (voices.js); geri kalan her ses üretilir.
import { synthLib } from './synth.js';
import { voiceLib } from './voice.js';
import { musicLib } from './music.js';
import { Voices, mouthAt } from './voices.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), pick = (a) => a[Math.floor(Math.random() * a.length)], rnd = (a, b) => a + Math.random() * (b - a);
const BUS = { eng: 0.62, sfx: 0.85, amb: 0.6, voice: 1.0, ui: 0.5, radio: 0.7 };

// sürekli çalan ses: yalnız duyulacağı zaman kaynağı açar, susunca kapatır
class Loop {
  constructor(s, name, bus) { this.s = s; this.name = name; this.bus = bus; this.src = null; this.q = 0; }
  set(g, rate = 1, lp = 0, pan = 0, off = -1) {
    const s = this.s, c = s.ctx; if (!c || !(g >= 0) || !(rate > 0) || !Number.isFinite(g + rate + lp + pan)) return; const t = c.currentTime;
    if (!this.src) {
      if (g < 0.004) return; const b = s.get(this.name); if (!b) return;
      this.src = c.createBufferSource(); this.src.buffer = b; this.src.loop = true; this.g = c.createGain(); this.g.gain.value = 0; this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = lp || 14000; this.p = s.panner(pan); this.src.playbackRate.value = rate;
      this.src.connect(this.f); this.f.connect(this.g); this.g.connect(this.p); this.p.connect(s.bus[this.bus]); this.src.start(0, (off < 0 ? Math.random() : off) * b.duration); this.q = t;
    }
    this.g.gain.setTargetAtTime(g, t, 0.05); this.src.playbackRate.setTargetAtTime(clamp(rate, 0.2, 4), t, 0.05); if (lp) this.f.frequency.setTargetAtTime(clamp(lp, 60, 15000), t, 0.06); if (this.p.pan) this.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.06);
    if (g >= 0.004) this.q = t; else if (t - this.q > 1) this.free();
  }
  free(fade = 0.06) { if (!this.src) return; const t = this.s.ctx.currentTime, n = [this.src, this.f, this.g, this.p]; this.g.gain.setTargetAtTime(0, t, fade); this.src.onended = () => n.forEach((q) => q.disconnect()); this.src.stop(t + fade * 6); this.src = null; }
}
// motor: devir bantları arasında geçiş
class Engine {
  constructor(s, diesel, bus = 'eng') { this.d = diesel; const L = diesel ? [['d700', 700], ['d1500', 1500], ['d2600', 2600]] : [['p800', 820], ['p2000', 2000], ['p3600', 3600], ['p5600', 5600]]; this.l = L.map(([n, r]) => [new Loop(s, n, bus), r]); }
  set(rpm, g, lp) { const L = this.l; for (let i = 0; i < L.length; i++) { const r = L[i][1], a = i ? L[i - 1][1] : 0, b = i < L.length - 1 ? L[i + 1][1] : 1e9; let w = 0; if (rpm <= r) w = !i ? 1 : clamp(Math.log(rpm / a) / Math.log(r / a), 0, 1); else w = b > 1e8 ? 1 : 1 - clamp(Math.log(rpm / r) / Math.log(b / r), 0, 1); L[i][0].set(g * Math.sin(w * Math.PI / 2), rpm / r, lp); } }
  free(f) { for (const [l] of this.l) l.free(f); }
}

export class Sound {
  // lines: kalabalık uğultusunda kullanılacak cümleler
  constructor({ low = false, muted = false, lines = [] } = {}) {
    this.low = low; this.muted = muted; this.raw = {}; this.buf = {}; this.ctx = null; this.live = 0; this.max = low ? 14 : 26; this.L = { x: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 }; this.talk = []; this.wait = new Map(); this.id = 0; this.tickT = 0; this.birdT = 4; this.hornT = 12; this.dogT = 25; this.clackS = 0; this.rpm = 850; this.gear = 0; this.shift = 0; this.cars = []; this.under = 0; this.lines = lines; this.ready = false; this.err = ''; this.vox = new Voices(low);
    this.spawnWorker();
  }
  // ---------- üretim ----------
  spawnWorker() {
    const src = `const S=(${synthLib})(),V=(${voiceLib})(S);let M,Q=[];const go=()=>{const j=Q.shift();if(!j)return postMessage({t:'done'});const a=j[2]();postMessage({t:'b',k:j[0],i:j[1],a},[a.buffer]);setTimeout(go,0)};
onmessage=(e)=>{const m=e.data;if(m.t==='say'){const a=V.say(m.x,m.o);postMessage({t:'v',id:m.id,a},[a.buffer])}else if(m.t==='song'){M??=(${musicLib})(S);const a=M.song(m.k,m.n);postMessage({t:'v',id:m.id,a},[a.buffer])}else{for(const k in S.BANK)S.BANK[k].forEach((f,i)=>Q.push([k,i,f]));Q.splice(14,0,['ir_hall',0,()=>S.impulse(2.1,701,2600)],['ir_street',0,()=>S.impulse(0.55,702,4200)],['murmur',0,()=>V.murmur(m.lines,0,m.n)],['murmur2',0,()=>V.murmur(m.lines,1,m.n)]);go()}}`;
    try {
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url); this.w = w;
      w.onmessage = (e) => { const m = e.data; if (m.t === 'b') this.put(m.k, m.i, m.a); else if (m.t === 'v') { const f = this.wait.get(m.id); this.wait.delete(m.id); f?.(m.a); } else { this.ready = true; URL.revokeObjectURL(url); } };
      w.onerror = (e) => { e.preventDefault?.(); this.fallback(); }; w.postMessage({ t: 'bank', lines: this.lines, n: this.low ? 6 : 9 });
    } catch { this.fallback(); }
  }
  // Worker'a izin yoksa (ör. sıkı güvenlik kuralı) ana iş parçacığında, karelere bölerek
  fallback() {
    if (this.jobs) return; this.w?.terminate?.(); this.w = null; const S = this.S = synthLib(), V = this.V = voiceLib(S); this.jobs = []; for (const k in S.BANK) S.BANK[k].forEach((f, i) => { if (!this.has(k, i)) this.jobs.push([k, i, f]); });
    this.jobs.splice(14, 0, ['ir_hall', 0, () => S.impulse(2.1, 701, 2600)], ['murmur', 0, () => V.murmur(this.lines, 0, 5)], ['ir_street', 0, () => S.impulse(0.55, 702, 4200)]); for (const [id, f] of this.wait) { this.wait.delete(id); f(null); }
  }
  // radyo şarkısı: Worker'da üretilir, çalmaya hazır tampon döner (Worker yoksa radyo sessiz kalır)
  song(k, n) { if (!this.w || !this.ctx) return Promise.resolve(null); return new Promise((ok) => { const id = ++this.id; this.wait.set(id, (a) => ok(a && this.ctx ? this.toBuf(a, 'muzik') : null)); this.w.postMessage({ t: 'song', id, k, n }); }); }
  has(k, i) { return !!(this.raw[k]?.[i] || this.buf[k]?.[i]); }
  // yükleme ekranında ve oyunda çağrılır; Worker çalışıyorsa hiçbir şey yapmaz
  pump(ms = 6) { if (!this.jobs) return; const t = performance.now(); while (this.jobs.length && performance.now() - t < ms) { const [k, i, f] = this.jobs.shift(); this.put(k, i, f()); } if (!this.jobs.length) this.ready = true; }
  put(k, i, a) { if (this.buf[k]?.[0]?.rec) return; if (this.ctx) (this.buf[k] ??= [])[i] = this.toBuf(a, k); else (this.raw[k] ??= [])[i] = a; if (this.ctx && k.startsWith('ir_')) this.reverb(); }
  toBuf(a, k) {
    // yankı tamponu bağlamla aynı örnekleme hızında olmak zorunda (diğer sesleri tarayıcı kendi çevirir)
    if (k.startsWith('ir_')) { const r = 32000 / this.ctx.sampleRate, n = Math.floor(a.length / r) - 1, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), o = b.getChannelData(0); for (let i = 0; i < n; i++) { const p = i * r, j = Math.floor(p); o[i] = a[j] + (a[j + 1] - a[j]) * (p - j); } return b; }
    const sr = k === 'city' || k === 'night' || k === 'yagmur' ? 11025 : k === 'say' || k === 'gok' || k.startsWith('murmur') ? 16000 : k === 'muzik' ? 22050 : 32000, b = this.ctx.createBuffer(1, a.length, sr); b.copyToChannel ? b.copyToChannel(a, 0) : b.getChannelData(0).set(a); return b;
  }
  get(k) { const v = this.buf[k]; if (!v) return null; const l = v.filter(Boolean); return l.length ? pick(l) : null; }
  // ---------- açma / kapama ----------
  // yalnız kullanıcı dokununca/tıklayınca çağrılmalı
  unlock() {
    if (this.muted) return; if (this.ctx) { if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume?.()?.catch?.(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = c.createGain(); this.master.gain.value = 0; const comp = this.comp = c.createDynamicsCompressor(); comp.threshold.value = -13; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18; this.out = c.createGain(); this.out.gain.value = 0.8; this.master.connect(comp); comp.connect(this.out); this.out.connect(c.destination); this.master.gain.setTargetAtTime(1, c.currentTime + 0.05, 0.25);
      this.bus = {}; for (const k in BUS) { const g = this.bus[k] = c.createGain(); g.gain.value = BUS[k]; g.connect(this.master); }
      this.hallIn = c.createGain(); this.hallIn.gain.value = 0; this.bus.sfx.connect(this.hallIn); this.bus.voice.connect(this.hallIn); this.strIn = c.createGain(); this.strIn.gain.value = 0.32; this.bus.sfx.connect(this.strIn); this.bus.voice.connect(this.strIn);
      const raw = this.raw; this.raw = {}; for (const k in raw) this.buf[k] = raw[k].map((a) => a && this.toBuf(a, k)); this.reverb(); this.recLoops();
      const L = (n, b) => new Loop(this, n, b); this.lp = { cityL: L('city', 'amb'), cityR: L('city', 'amb'), nightL: L('night', 'amb'), nightR: L('night', 'amb'), mur: L('murmur', 'amb'), mur2: L('murmur2', 'amb'), wind: L('wind', 'amb'), cricket: L('cricket', 'amb'), roll: L('roll', 'eng'), skid: L('skid', 'sfx'), ray: L('ray', 'sfx'), whine: L('whine', 'sfx'), squeal: L('squeal', 'sfx'), rain: L('yagmur', 'amb'), rotor: L('heli', 'eng') };
    } catch (e) { this.err = String(e); this.ctx = null; }
  }
  reverb() {
    const c = this.ctx, mk = (k, from, gain) => { const b = this.buf[k]?.[0]; if (!b || this['cv_' + k]) return; const v = c.createConvolver(); v.normalize = true; v.buffer = b; const g = c.createGain(); g.gain.value = gain; from.connect(v); v.connect(g); g.connect(this.master); this['cv_' + k] = v; };
    if (!this.low) mk('ir_street', this.strIn, 0.45); if (this.under || !this.low) mk('ir_hall', this.hallIn, 0.9);
  }
  // menüde sesler kısılır; ağır çekimde boğuklaşır
  duck(on) { if (this.ctx && !this.muted) this.comp && this.out.gain.setTargetAtTime((on ? 0.25 : 1) * 0.8 * (this.volume ?? 1), this.ctx.currentTime, 0.12); }
  setVolume(v) { this.volume = v; this.duck(false); }
  slow(k) { if (k === this.slowK || !this.ctx) return; this.slowK = k; const f = this.slowF ??= (() => { const b = this.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 20000; b.Q.value = 0.3; this.out.disconnect(); this.out.connect(b); b.connect(this.ctx.destination); return b; })(); f.frequency.setTargetAtTime(k < 0.9 ? 900 : 20000, this.ctx.currentTime, 0.08); }
  setMuted(m) { this.muted = m; const c = this.ctx; if (!m && this.want) setTimeout(() => this.loadVoices(), 200); if (!c) { if (!m) this.unlock(); return; } if (m) { this.master.gain.setTargetAtTime(0, c.currentTime, 0.04); setTimeout(() => { if (this.muted) c.suspend?.()?.catch?.(() => {}); }, 260); } else { c.resume?.()?.catch?.(() => {}); this.master.gain.setTargetAtTime(1, c.currentTime + 0.02, 0.08); } }
  hidden(h) { const c = this.ctx; if (!c || this.muted) return; (h ? c.suspend?.() : c.resume?.())?.catch?.(() => {}); }
  get on() { return !!this.ctx && !this.muted && this.ctx.state === 'running'; }
  panner(p) { const c = this.ctx; if (!c.createStereoPanner) return c.createGain(); const n = c.createStereoPanner(); n.pan.value = clamp(p, -1, 1); return n; }
  // yağmur (0..1) ve oyuncunun helikopteri; her karede çağrılır
  rain(k, inside) { this.lp?.rain.set(k * (inside ? 0.45 : 0.8), 1, inside ? 1600 : 9000); }
  rotor(k, up = 0) { this.lp?.rotor.set(k * 0.75, 0.35 + k * 0.62 + up * 0.04, 6000); }
  // ---------- konum ----------
  listen(x, z, fx, fz, dt) { if (!Number.isFinite(x + z + fx + fz)) return; const L = this.L; if (dt > 0) { const k = Math.min(1, dt * 6), vx = (x - L.x) / dt, vz = (z - L.z) / dt; if (Math.hypot(vx, vz) < 90) { L.vx += (vx - L.vx) * k; L.vz += (vz - L.vz) * k; } } L.x = x; L.z = z; const l = Math.hypot(fx, fz) || 1; L.rx = -fz / l; L.rz = fx / l; }
  spat(x, z, ref = 7) { const L = this.L, dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 0.01; return { d, g: ref / (ref + Math.max(0, d - ref) * 1.25) * clamp((130 - d) / 40, 0, 1), pan: (dx * L.rx + dz * L.rz) / d * 0.85 * Math.min(1, d / 5), lp: clamp(15000 * Math.exp(-d / 42), 700, 15000) }; }
  // ---------- tek seslik ----------
  one(b, { vol = 1, rate = 1, pan = 0, lp = 0, hp = 0, bus = 'sfx', delay = 0, dur = 0, loop = false, keep = false } = {}) {
    const c = this.ctx; if (!b || !this.on || (this.live >= this.max && !keep) || !(vol > 0.003) || !Number.isFinite(vol + rate + pan + lp)) return null;
    const s = c.createBufferSource(), g = c.createGain(), p = this.panner(pan), t = c.currentTime + delay; s.buffer = b; s.loop = loop; s.playbackRate.value = rate; g.gain.value = vol; let f = null, h = null, last = s; if (hp) { h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp; h.Q.value = 1.4; last.connect(h); last = h; } if (lp && lp < 9000) { f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; last.connect(f); last = f; } last.connect(g);
    g.connect(p); p.connect(this.bus[bus]); this.live++; s.onended = () => { this.live--; s.disconnect(); h?.disconnect(); f?.disconnect(); g.disconnect(); p.disconnect(); }; if (dur) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.setValueAtTime(vol, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur); } s.start(t); if (dur) s.stop(t + dur + 0.02); return { s, g, p, f };
  }
  play(k, o) { return this.on ? this.one(this.get(k), o) : null; }
  ui(k, vol = 1, rate = 1, delay = 0) { return this.play(k, { vol, rate, delay, bus: 'ui', keep: true }); }
  at(k, x, z, { vol = 1, rate = rnd(0.94, 1.06), ref = 7, delay = 0, dur = 0, loop = false } = {}) { if (!this.on) return null; const q = this.spat(x, z, ref); return this.one(this.get(k), { vol: vol * q.g, rate, pan: q.pan, lp: q.lp, delay, dur, loop }); }
  step(x, z, run, vol, surf = 'tas') { this.at('adim_' + (this.under ? 'fayans' : surf), x, z, { vol: vol * (run ? 1.5 : 1), rate: rnd(0.9, 1.12), ref: 6 }); }
  crash(x, z, hit) { const k = hit > 17 ? 2 : hit > 9 ? 1 : 0; this.at('crash' + k, x, z, { vol: clamp(0.35 + hit / 24, 0.3, 1.1), ref: 12, rate: rnd(0.92, 1.08) }); }
  carHorn(x, z, type, dur = rnd(0.25, 0.7)) { const k = type === 'bus' ? 'hornbus' : Math.random() < 0.5 ? 'horn' : 'horn2'; this.at(k, x, z, { vol: 0.5, rate: rnd(0.95, 1.06), ref: 9, dur, loop: true }); }
  // basılı tutulan korna
  honk(on, type) {
    if (on) { if (this.hrn || !this.on) return; const b = this.get(type === 'bus' ? 'hornbus' : 'horn'); if (!b) return; this.hrn = this.one(b, { vol: 0.42, loop: true, keep: true }); if (!this.hrn) return; this.hrnT = this.ctx.currentTime; this.hrn.g.gain.setValueAtTime(0, this.hrnT); this.hrn.g.gain.linearRampToValueAtTime(0.42, this.hrnT + 0.025); }
    else if (this.hrn) { const t = Math.max(this.ctx.currentTime, this.hrnT + 0.16), h = this.hrn; this.hrn = null; h.g.gain.setTargetAtTime(0, t, 0.025); h.s.stop(t + 0.18); }
  }
  // ---------- konuşma ----------
  say(text, o, cb) { if (this.w) { const id = ++this.id; this.wait.set(id, cb); this.w.postMessage({ t: 'say', id, x: text, o }); } else if (this.V) cb(this.V.say(text, o)); }
  // kayıtlı konuşmalar oyun başladıktan sonra, arka planda yüklenir (ses kapalıysa açılınca)
  async loadVoices() { this.want = true; if (this.muted) return false; if (await this.vox.load()) this.recLoops(); return this.vox.ready; }
  // kalabalık uğultusunun kayıtlı olanı, sentez olanın yerine geçer
  async recLoops() { if (!this.ctx || !this.vox.ready || this.recL) return; this.recL = true; for (const [k, l] of [['murmur', 'mur'], ['murmur2', 'mur2']]) { const b = await this.vox.loop(this.ctx, k); if (b) { b.rec = true; this.buf[k] = [b]; this.lp[l].free(0.2); } } }
  // text: söz ya da sözün parçaları. Kaydı varsa süresini (sn) döndürür. pd: { x, z, act: ses, rate: hız, mega: megafon, voice: sentez sesi }
  voice(text, pd, vol = 0.7) {
    const P = Array.isArray(text) ? text : [text], act = this.vox.ready ? this.vox.cast(pd.act, P) : null, rate = pd.rate || 1, len = act ? this.vox.len(act, P) / rate : 0; if (!this.on) return len;
    if (this.talk.length >= (this.low ? 2 : 4)) { if (vol < 0.9) return len; const i = this.talk.findIndex((q) => !q.pd.hero); if (i < 0) return len; const o = this.talk.splice(i, 1)[0]; o.off = true; o.n?.forEach((n) => n.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03)); }
    const e = { pd, vol: vol * (act ? (pd.mega ? 1.5 : 1.15) : 1.5), n: null, ref: pd.mega ? 13 : pd.ref || 6, off: false }, t0 = performance.now(), end = () => { const i = this.talk.indexOf(e); if (i >= 0) this.talk.splice(i, 1); }; this.talk.push(e);
    const play = (bufs, r) => {
      const q = this.spat(pd.x, pd.z, e.ref); let at = 0.02; e.n = []; for (const b of bufs) { const n = this.one(b, { vol: e.vol * q.g, rate: r, pan: q.pan, lp: pd.mega || pd.tel ? Math.min(3400, q.lp) : act ? q.lp : Math.min(8900, q.lp), hp: pd.mega || pd.tel ? 420 : 0, bus: 'voice', keep: true, delay: at }); if (n) e.n.push(n); at += b.duration / r; }
      const n = e.n[e.n.length - 1]; if (!n) return end(); const o = n.s.onended; n.s.onended = () => { o(); end(); };
    };
    if (act) { pd.lip = { t: 0, q: [] }; const lip = pd.lip; Promise.all(P.map((t) => this.vox.get(this.ctx, act, t))).then((R) => { if (e.off) return; if (!this.on || R.some((r) => !r) || performance.now() - t0 > (pd.hero ? 2500 : 1200)) return end(); play(R.map((r) => r.b), rate); lip.t = this.ctx.currentTime + 0.02; lip.r = rate; lip.q = R.map((r) => [r.b.duration, r.m]); }); return len; }
    const v = pd.voice || { p: 120, f: 1 }; this.say(P.join(' '), { p: v.p, f: v.f, old: v.old, seed: Math.floor((pd.seed || 0.3) * 1e6), loud: vol >= 0.9 ? 1 : 0 }, (a) => { if (e.off) return; if (!a || !this.on || performance.now() - t0 > 900) return end(); play([this.toBuf(a, 'say')], 1); }); return 0;
  }
  // sözü yarıda keser (oyuncu konuşmayı geçti)
  hush(pd) { pd.lip = { t: 0, q: [] }; for (let i = this.talk.length - 1; i >= 0; i--) { const e = this.talk[i]; if (e.pd !== pd) continue; this.talk.splice(i, 1); e.off = true; if (e.n) for (const n of e.n) { n.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); try { n.s.stop(this.ctx.currentTime + 0.2); } catch { /* bitmiş */ } } } }
  // kayıtlı konuşan kişinin o andaki ağız açıklığı (0–1); kayıt çalmıyorsa -1
  mouth(pd) { const l = pd.lip; if (!l) return -1; if (!l.t) return 0; let t = (this.ctx.currentTime - l.t) * l.r; for (const [d, m] of l.q) { if (t < d) return t > 0 ? mouthAt(m, t) : 0; t -= d; } return 0; }
  // istasyon/vagon anonsu
  announce(text, gong = true) {
    if (!this.on || this.ctx.currentTime < (this.annT || 0)) return; const c = this.ctx, rec = this.vox.has('a', text), at = gong ? 1.5 : 0.1; this.annT = c.currentTime + 1.2 + at + (rec ? this.vox.len('a', [text]) : text.length * 0.085); if (gong) this.play('gong', { vol: 0.34, keep: true });
    if (rec) { const t0 = c.currentTime; this.vox.get(c, 'a', text).then((r) => { if (r && this.on) this.one(r.b, { vol: 0.8, delay: Math.max(0, at - (c.currentTime - t0)), bus: 'voice', lp: 6500, hp: 260, keep: true }); }); }
    else this.say(text, { p: 196, f: 1.16, seed: 5 }, (a) => { if (a && this.on) this.one(this.toBuf(a, 'say'), { vol: 0.62, delay: at, bus: 'voice', lp: 5200, keep: true }); });
  }
  // ---------- oyuncu aracı ----------
  enterCar(v, running) { this.car = v; this.eng?.free(); this.eng = null; this.diesel = v.type === 'bus' || v.type === 'van'; this.gear = 0; this.rpm = running ? 900 : 0; this.play('door_o', { vol: 0.5 }); this.play('door_c', { vol: 0.75, delay: 0.42 }); this.startAt = this.ctx ? this.ctx.currentTime + (running ? 0.05 : 1.15) : 0; if (!running) this.play('starter', { vol: 0.5, delay: 0.62, rate: this.diesel ? 0.82 : 1 }); }
  leaveCar() { if (!this.car) return; this.car = null; this.honk(false); this.eng?.free(0.12); this.eng = null; this.lp?.roll.free(); this.lp?.skid.free(); this.play('door_o', { vol: 0.45, delay: 0.1 }); this.play('door_c', { vol: 0.7, delay: 0.55 }); }
  // vites modeli: hızdan ve gazdan devir çıkarır
  drive(dt, speed, thr, slip) {
    const v = Math.abs(speed), R = this.diesel ? [2.4, 4.2, 6.6, 9.6, 12.5] : [2.3, 4.0, 5.9, 8.0, 10.4], idle = this.diesel ? 680 : 830, top = this.diesel ? 2900 : 6000, of = (g) => v / R[g] * 1000, a = Math.max(0, thr);
    this.shift -= dt; if (this.shift <= 0) { const r = of(this.gear), up = (this.diesel ? 1700 : 2500) + a * (this.diesel ? 700 : 2600), dn = (this.diesel ? 900 : 1350) + a * (this.diesel ? 300 : 900); if (r > up && this.gear < 4 && speed > 0) { this.gear++; this.shift = 0.32; } else if (r < dn && this.gear > 0 && of(this.gear - 1) < up * 0.92) { this.gear--; this.shift = 0.22; } }
    const cut = this.shift > 0.12, slipR = v < 4 ? a * (this.diesel ? 700 : 1500) * (1 - v / 5) : 0, tgt = clamp(Math.max(idle, of(this.gear)) + slipR + clamp(slip - 3, 0, 5) * a * 160, idle, top); this.rpm += (tgt - this.rpm) * Math.min(1, dt * (cut ? 9 : 7)); this.load = cut ? 0.15 : 0.25 + a * 0.75;
    if (!this.on || !this.car) return; if (this.ctx.currentTime < this.startAt) return; this.eng ??= new Engine(this, this.diesel); const j = this.rpm < idle * 1.15 ? 1 + Math.sin(this.ctx.currentTime * 9) * 0.008 : 1;
    this.eng.set(this.rpm * j, 0.34 + this.load * 0.42 + this.rpm / top * 0.12, 1100 + this.load * 5200 + this.rpm * 0.6); this.lp.roll.set(Math.min(0.5, Math.pow(v / 26, 1.25) * 0.55), 0.55 + v / 34, 900 + v * 130); this.lp.skid.set(v > 2 ? clamp((slip - 2.6) / 6, 0, 1) * 0.5 : 0, clamp(0.82 + slip * 0.022, 0.8, 1.15));
  }
  // ---------- trafik ----------
  // list: hareket hâlindeki araçlar (Traffic'in Vehicle nesneleri)
  traffic(list, dt) {
    if (!this.on) return; this.tT = (this.tT || 0) - dt; const N = this.low ? 3 : 6;
    if (this.tT <= 0) { this.tT = 0.3; const near = list.map((v) => [Math.hypot(v.x - this.L.x, v.z - this.L.z), v]).filter((a) => a[0] < 75).sort((a, b) => a[0] - b[0]).slice(0, N).map((a) => a[1]); for (let i = this.cars.length - 1; i >= 0; i--) { const s = this.cars[i]; if (!near.includes(s.v)) { s.e.free(0.12); s.r.free(0.12); this.cars.splice(i, 1); } } for (const v of near) if (this.cars.length < N && !this.cars.some((s) => s.v === v)) { const d = v.type === 'bus' || v.type === 'van'; this.cars.push({ v, d, e: new Loop(this, d ? 'd1500' : 'p2000', 'eng'), r: new Loop(this, 'roll', 'eng'), rpm: 1000, k: rnd(0.92, 1.1), mv: false }); } }
    for (const s of this.cars) {
      const v = s.v, q = this.spat(v.x, v.z, 6), sp = Math.abs(v.speed), dx = (v.x - this.L.x) / q.d, dz = (v.z - this.L.z) / q.d, [fx, fz] = v.fwd(), vr = (fx * v.speed - this.L.vx) * dx + (fz * v.speed - this.L.vz) * dz, dop = clamp(340 / (340 + vr), 0.84, 1.2), gp = s.d ? 5.5 : 6.5, tgt = (s.d ? 750 : 950) + (sp < gp ? sp / gp : 0.45 + ((sp - gp) % gp) / gp * 0.55) * (s.d ? 1050 : 1700); s.rpm += (tgt - s.rpm) * Math.min(1, dt * 4);
      s.e.set(q.g * (s.d ? 0.46 : 0.3) * (sp > 0.5 ? 1 : 0.6), s.rpm * s.k / (s.d ? 1500 : 2000) * dop, Math.min(q.lp, 3800), q.pan); s.r.set(q.g * Math.min(0.42, sp / 36), (0.6 + sp / 34) * dop, q.lp, q.pan);
      if (sp > 2.5) s.mv = true; else if (s.mv && sp < 0.3) { s.mv = false; if (v.type === 'bus') this.at('air', v.x, v.z, { vol: 0.5 }); }
    }
  }
  // ---------- siren ve helikopter ----------
  // list: sireni açık araçlar; me: oyuncunun kullandığı polis arabası; hel: { x, z, y } ya da null
  sirens(list, me, hel, dt) {
    if (!this.on) return; this.srT = (this.srT || 0) - dt; const S = this.sir ??= [];
    if (this.srT <= 0) { this.srT = 0.35; const near = list.map((v) => [v === me ? 0 : Math.hypot(v.x - this.L.x, v.z - this.L.z), v]).filter((a) => a[0] < 230).sort((a, b) => a[0] - b[0]).slice(0, this.low ? 2 : 3).map((a) => a[1]); for (let i = S.length - 1; i >= 0; i--) if (!near.includes(S[i].v)) { S[i].a.free(0.1); S[i].b.free(0.1); S.splice(i, 1); } for (const v of near) if (!S.some((s) => s.v === v)) S.push({ v, a: new Loop(this, 'siren', 'sfx'), b: new Loop(this, 'siren2', 'sfx'), k: rnd(0.95, 1.06), m: Math.random() * 9, w: 1 }); }
    for (const s of S) {
      const v = s.v, own = v === me, q = this.spat(v.x, v.z, 12), dx = (v.x - this.L.x) / q.d, dz = (v.z - this.L.z) / q.d, dop = own ? 1 : clamp(340 / (340 + ((v.vx || 0) - this.L.vx) * dx + ((v.vz || 0) - this.L.vz) * dz), 0.86, 1.16); s.m += dt; const yelp = q.d < 45 && s.m % 9 > 5 ? 1 : 0; s.w += ((yelp ? 0 : 1) - s.w) * Math.min(1, dt * 9);
      const g = own ? 0.2 : 12 / (12 + Math.max(0, q.d - 12)) * clamp((230 - q.d) / 70, 0, 1) * 0.34 / Math.sqrt(S.length), lp = own ? 5200 : Math.max(900, q.lp); s.a.set(g * s.w, s.k * dop, lp, own ? 0 : q.pan); s.b.set(g * (1 - s.w), s.k * dop, lp, own ? 0 : q.pan);
    }
    const H = this.hel ??= new Loop(this, 'heli', 'sfx'); if (hel) { const q = this.spat(hel.x, hel.z, 30), d = Math.hypot(q.d, hel.y); H.set(26 / (26 + d) * clamp((320 - d) / 120, 0, 1) * 0.75, 1, clamp(7000 * Math.exp(-d / 110), 500, 7000), q.pan * 0.7); } else H.set(0);
  }
  quiet() { for (const s of this.sir || []) { s.a.free(0.1); s.b.free(0.1); } if (this.sir) this.sir.length = 0; this.hel?.free(0.15); }
  // ---------- metro treni ----------
  train(near, v, acc, ride, m) { this.trn = { near, v, acc, ride, m }; }
  // ---------- ortam ----------
  // s: { night, hour, weather, speed, under, people, green, walk }
  ambient(dt, s) {
    if (this.jobs?.length && (this.pumpT = (this.pumpT || 0) - dt) <= 0) { this.pumpT = 0.35; this.pump(1); } if (!this.on) return; const near = this.L;
    for (const e of this.talk) if (e.n) { const q = this.spat(e.pd.x, e.pd.z, e.ref), t = this.ctx.currentTime; for (const n of e.n) { n.g.gain.setTargetAtTime(e.vol * q.g, t, 0.05); if (n.p.pan) n.p.pan.setTargetAtTime(q.pan, t, 0.05); } }
    const rd = this.talk.some((e) => e.pd.hero) ? 0.3 : 1; if (rd !== this.rd) { this.rd = rd; this.bus.radio.gain.setTargetAtTime(BUS.radio * rd, this.ctx.currentTime, 0.15); } // hikâye konuşulurken radyo kısılır
    this.tickT -= dt; if (this.tickT > 0) return; const el = 0.1 - this.tickT; this.tickT = 0.1; const L = this.lp, up = s.under ? 0 : 1, day = 1 - s.night;
    if (s.under !== !!this.under) { this.under = s.under ? 1 : 0; this.reverb(); const t = this.ctx.currentTime; this.hallIn.gain.setTargetAtTime(s.under ? 0.5 : 0, t, 0.2); this.strIn.gain.setTargetAtTime(s.under ? 0 : 0.32, t, 0.2); }
    const busy = s.hour > 7 && s.hour < 21 ? 1 : 0.65, cd = 0.4 * day * busy * up, cn = 0.34 * s.night * up; L.cityL.set(cd, 1, 0, -0.75, 0); L.cityR.set(cd, 1, 0, 0.75, 0.47); L.nightL.set(cn, 1, 0, -0.75, 0); L.nightR.set(cn, 1, 0, 0.75, 0.47);
    const mu = Math.min(0.42, s.people * 0.03) * (s.under ? 1.1 : 1); L.mur.set(mu, 1, s.under ? 2600 : 3400, -0.35); L.mur2.set(mu * 0.8, 0.96, s.under ? 2200 : 3000, 0.4);
    L.wind.set(up * (0.05 + s.weather * 0.16 + Math.pow(Math.min(1, s.speed / 42), 1.7) * 0.55), 0.8 + s.speed / 70, 700 + s.speed * 60); L.cricket.set(up * s.night * (s.green ? 0.2 : 0.07) * (1 - s.weather));
    if (up) {
      const p = (lo, hi) => { const a = Math.random() * 6.283, d = rnd(lo, hi); return [near.x + Math.cos(a) * d, near.z + Math.sin(a) * d]; };
      this.birdT -= el; if (this.birdT <= 0) { this.birdT = rnd(1.2, 5) / (s.green ? 1.8 : 1) * (s.hour < 9 ? 0.6 : 1); if (day > 0.6 && s.speed < 15) { const q = Math.random(); this.at(q < 0.76 ? 'kus' : q < 0.9 ? 'guvercin' : 'karga', ...p(9, 38), { vol: q < 0.76 ? 0.34 : 0.42, rate: rnd(0.85, 1.25) }); } }
      this.hornT -= el; if (this.hornT <= 0) { this.hornT = rnd(14, 45); if (busy === 1) { const [x, z] = p(55, 95); this.carHorn(x, z, 'x', rnd(0.15, 0.5)); if (Math.random() < 0.4) this.at('horn', x, z, { vol: 0.5, dur: 0.3, loop: true, ref: 9, delay: 0.7 }); } }
      this.dogT -= el; if (this.dogT <= 0) { this.dogT = rnd(18, 55) * (s.night > 0.5 ? 0.6 : 1.4); this.at('bark', ...p(45, 85), { vol: 0.8, rate: rnd(0.75, 1.1) }); }
    }
    const T = s.under && this.trn ? this.trn : null, n = T ? T.near : 0, v = T ? T.v : 0; L.ray.set(n * clamp(v * 1.3, 0, 1) * 0.75, 0.55 + v * 0.75, T?.ride ? 2600 : 1500 + n * 5000); L.whine.set(T ? n * clamp(v * 3, 0, 1) * (T.acc > 0.05 ? 0.2 : T.acc < -0.05 ? 0.16 : 0.05) * (T.ride ? 0.7 : 1) : 0, 0.35 + v * 1.7, 5000); L.squeal.set(T && T.acc < -0.05 && v < 0.33 && v > 0.015 ? n * 0.16 : 0, 0.92 + v * 0.3);
    if (T && T.ride && v > 0.1) { this.clackS += T.m * el; if (this.clackS > 18) { this.clackS -= 18; this.play('clack', { vol: 0.2 + v * 0.22, rate: rnd(0.93, 1.05), pan: rnd(-0.3, 0.3) }); this.play('clack', { vol: 0.12 + v * 0.1, rate: 0.9, delay: 2.2 / Math.max(3, T.m), pan: 0.2 }); } }
  }
}
