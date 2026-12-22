// Ses bankası: bütün efektler matematikle üretilir (kayıt/örnek dosya yok).
// Her şey tek fonksiyonun içindedir: audio.js bu fonksiyonun metnini ayrı bir iş parçacığına (Worker) verir,
// böylece üretim oyunu takmaz. Worker açılamazsa aynı fonksiyon ana iş parçacığında parça parça çalışır.
export function synthLib() {
const SR = 32000;
const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const TAU = Math.PI * 2, F32 = (sec, sr = SR) => new Float32Array(Math.round(sec * sr));
// ikinci derece süzgeç (RBJ)
function biquad(type, f, q = 0.707, sr = SR) {
  const w = TAU * Math.min(f, sr * 0.47) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; let b0, b1, b2;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else { b0 = al; b1 = 0; b2 = -al; }
  b0 /= a0; b1 /= a0; b2 /= a0; const a1 = -2 * c / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
// uçları birleşen döngü: süzgeç iki tur döner, ikinci tur kullanılır
const ring = (src, fn) => { const o = new Float32Array(src.length); for (let p = 0; p < 2; p++) for (let i = 0; i < src.length; i++) o[i] = fn(src[i], i); return o; };
const noise = (n, R) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = R() * 2 - 1; return a; };
function level(a, rms, peak = 0.95) { let s = 0, m = 0, d = 0; for (const v of a) d += v; d /= a.length || 1; for (let i = 0; i < a.length; i++) { a[i] -= d; s += a[i] * a[i]; m = Math.max(m, Math.abs(a[i])); } const k = Math.min(rms / (Math.sqrt(s / a.length) || 1), peak / (m || 1)); for (let i = 0; i < a.length; i++) a[i] *= k; return a; }
const peakTo = (a, p) => level(a, 99, p);
const fadeOut = (a, sec = 0.02, sr = SR) => { const n = Math.min(a.length, Math.round(sec * sr)); for (let i = 0; i < n; i++) a[a.length - 1 - i] *= i / n; return a; };
const mix = (d, s, at, g = 1, sr = SR, wrap = false) => { let i0 = Math.round(at * sr); for (let i = 0; i < s.length; i++) { let k = i0 + i; if (wrap) k %= d.length; if (k >= 0 && k < d.length) d[k] += s[i] * g; } return d; };

// ---------------------------------------------------------------- motor
// Dört silindirli motor: her ateşleme egzoz borusuna bir basınç darbesi verir; boru ve susturucu rezonansları sabittir.
function engine(rpm, { diesel = false, load = 0.6, seed = 3, len = 1.15 } = {}) {
  const R = rng(seed + rpm), cyl = 4, cyc = Math.max(3, Math.round(rpm / 120 * len)), n = Math.round(SR * cyc * 120 / rpm), ex = new Float32Array(n), kn = new Float32Array(n);
  const amp = [1, 0.86 + R() * 0.2, 0.93 + R() * 0.12, 0.82 + R() * 0.2], jit = [0, (R() - 0.5) * 0.06, (R() - 0.5) * 0.05, (R() - 0.5) * 0.06], fires = cyc * cyl, t1 = (diesel ? 2.6 : 1.9) * SR / 1000;
  for (let k = 0; k < fires; k++) {
    const at = (k + jit[k % cyl] + (R() - 0.5) * 0.02) * n / fires, a = amp[k % cyl] * (1 + (R() - 0.5) * (rpm < 1100 ? 0.3 : 0.12)), L = Math.round(t1 * 7), i0 = Math.round(at);
    for (let i = 0; i < L; i++) { const e = Math.exp(-i / t1) * (1 - Math.exp(-i / (t1 * 0.16))), j = (i0 + i + n) % n; ex[j] += a * e * (1 + (R() - 0.5) * 0.9 * load); const m = i - t1 * 1.9; if (m > 0) ex[j] -= a * 0.5 * Math.exp(-m / (t1 * 1.5)); }
    if (diesel) for (let i = 0; i < 160; i++) kn[(i0 + i + n) % n] += (R() - 0.5) * a * Math.exp(-i / 34) * (0.6 + R() * 0.6);
    else for (let i = 0; i < 40; i++) kn[(i0 + i + Math.round(n / fires / 2)) % n] += (R() - 0.5) * 0.22 * Math.exp(-i / 9); // supap tıkırtısı
  }
  let dc = 0; for (const v of ex) dc += v; dc /= n; for (let i = 0; i < n; i++) ex[i] -= dc;
  const D = Math.round(SR * (diesel ? 0.0078 : 0.0057)), dl = new Float32Array(D); let di = 0, lp = 0; const modes = (diesel ? [[74, 2.2, 1.2], [148, 2.6, 0.8], [310, 3, 0.4], [720, 2, 0.2], [1700, 1.4, 0.1]] : [[92, 2.2, 1.0], [178, 2.6, 0.8], [395, 3, 0.45], [860, 2.4, 0.24], [2100, 1.3, 0.1]]).map(([f, q, g]) => [biquad('bp', f, q), g]);
  const kb = biquad('bp', diesel ? 1900 : 4200, 0.9), hp = biquad('hp', 60), nb = biquad('bp', 900, 0.5), top = biquad('lp', 3600, 0.6), md = biquad('bp', diesel ? 560 : 780, 0.55); let env = 0, pv = 0;
  const o = ring(ex, (x, i) => { lp += (dl[di] - lp) * 0.42; const y = x - 0.52 * lp; dl[di] = y; di = (di + 1) % D; let s = y * 0.55; for (const [f, g] of modes) s += f(x) * g * 2.4; env += (Math.abs(x) - env) * 0.02; s += nb(R() * 2 - 1) * (0.05 + env * 1.4) * load; const y1 = Math.tanh(s * 2.1), em = top(y1 * 0.3 + (y1 - pv) * 5.5 + md(y1) * 1.1); pv = y1; return hp(em + kb(kn[i]) * (diesel ? 1.3 : 0.5)); });
  return level(o, 0.2, 0.95);
}

// ---------------------------------------------------------------- döngüler
const loopNoise = (sec, seed, fn, rms) => { const R = rng(seed); return level(ring(noise(Math.round(sec * SR), R), fn(R)), rms); };
const skid = () => { const R = rng(11), n = Math.round(1.3 * SR), src = noise(n, R), b1 = biquad('bp', 1150, 7), b2 = biquad('bp', 2350, 6), b3 = biquad('bp', 3600, 3), b4 = biquad('bp', 700, 1); let ph = 0, f = 0; const cyc = Math.round(860 * 1.3); return level(ring(src, (x, i) => { const w = TAU * i / n; f = 860 + 60 * Math.sin(w * 3) + 35 * Math.sin(w * 11 + 1); ph += f / SR; if (i === 0) ph = 0; const saw = 2 * (ph % 1) - 1, s = saw * (0.55 + 0.45 * Math.sin(w * 23 + Math.sin(w * 5) * 3)); return b1(s * 0.8 + x * 0.5) + b2(s * 0.7 + x * 0.5) * 0.8 + b3(s * 0.4 + x * 0.5) * 0.4 + b4(x) * 0.35 + cyc * 0; }), 0.2); };
const roll = () => loopNoise(1.7, 21, (R) => { const a = biquad('bp', 480, 0.7), b = biquad('bp', 1250, 0.8), c = biquad('lp', 160); let g = 0; return (x) => { g += ((R() < 0.004 ? R() * 1.6 : 0) - g) * 0.012; return a(x) * (0.8 + g) + b(x) * 0.42 + c(x) * 0.9; }; }, 0.17);
const wind = () => loopNoise(2.6, 31, () => { const a = biquad('bp', 380, 0.6), b = biquad('lp', 900); let i = 0; return (x) => { const w = TAU * i++ / (2.6 * SR); return b(a(x)) * (0.75 + 0.25 * Math.sin(w * 2) + 0.15 * Math.sin(w * 5 + 1)); }; }, 0.17);
const hornLoop = (fs, bus) => { const n = Math.round(0.5 * SR), o = new Float32Array(n); for (const f0 of fs) { const f = Math.round(f0 * 0.5) / 0.5; for (let h = 1; h < 14; h++) { const fr = f * h; if (fr > 7500) break; const a = 1 / Math.pow(h, 0.75) * Math.exp(-((fr - (bus ? 900 : 1900)) ** 2) / (bus ? 2.6e6 : 4.5e6)) + 0.12 / h; for (let i = 0; i < n; i++) o[i] += Math.sin(TAU * fr * i / SR + h * h) * a; } } for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] * 0.8); return level(o, 0.22); };
const railRumble = () => loopNoise(2.2, 41, () => { const a = biquad('lp', 110), b = biquad('bp', 260, 1.2), c = biquad('bp', 640, 2.5), d = biquad('bp', 1500, 1.4); let i = 0; return (x) => { const w = TAU * i++ / (2.2 * SR); return a(x) * 3.4 + b(x) * 0.8 * (1 + 0.3 * Math.sin(w * 7)) + c(x) * 0.3 * (1 + 0.5 * Math.sin(w * 13)) + d(x) * 0.1; }; }, 0.2);
const motorWhine = () => { const n = Math.round(1.0 * SR), o = new Float32Array(n); for (const [f, a] of [[220, 0.5], [440, 0.9], [660, 0.35], [880, 0.5], [1320, 0.25], [1760, 0.16], [2640, 0.07]]) for (let i = 0; i < n; i++) o[i] += Math.sin(TAU * f * i / SR + 0.6 * Math.sin(TAU * 6 * i / SR)) * a * (1 + 0.2 * Math.sin(TAU * 11 * i / SR)); return level(o, 0.2); };
const brakeSqueal = () => loopNoise(1.4, 47, () => { const a = biquad('bp', 2350, 26), b = biquad('bp', 3140, 34), c = biquad('bp', 4700, 18); return (x) => a(x) * 3 + b(x) * 2 + c(x); }, 0.16);

// ---------------------------------------------------------------- tek vuruşlar
const thump = (f0, f1, dur, seed, nz = 0.4) => { const R = rng(seed), o = F32(dur), lp = biquad('lp', 520); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, f = f1 + (f0 - f1) * Math.exp(-t * 28); ph += f / SR; o[i] = Math.sin(TAU * ph) * Math.exp(-t * 5.5 / dur) * (1 - Math.exp(-t * 900)) + lp(R() * 2 - 1) * nz * Math.exp(-t * 26); } return o; };
const metal = (dur, seed, n = 20, lo = 260, hi = 5200) => { const R = rng(seed), o = F32(dur); for (let k = 0; k < n; k++) { const f = lo * Math.pow(hi / lo, R()), a = 0.4 + R() * 0.6, d = (5 + R() * 22) * Math.pow(f / 900, 0.45), p = R() * TAU, dt = R() * 0.012; for (let i = Math.round(dt * SR); i < o.length; i++) { const t = i / SR - dt; o[i] += Math.sin(TAU * f * t + p) * a * Math.exp(-t * d); } } return o; };
const crunch = (dur, seed, dens, f = 1700) => { const R = rng(seed), o = F32(dur), b = biquad('bp', f, 0.6), h = biquad('hp', 260); let e = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; if (R() < dens * Math.exp(-t * 4.5 / dur) / SR * 100) e = Math.max(e, R() * Math.exp(-t * 3.4 / dur)); e *= 0.9955; o[i] = h(b((R() * 2 - 1) * e) * 1.6 + (R() * 2 - 1) * e * 0.25); } return o; };
const glass = (dur, seed, n) => { const R = rng(seed), o = F32(dur); for (let k = 0; k < n; k++) { const at = Math.pow(R(), 1.8) * dur * 0.75, f = 2600 + R() * 6800, d = 28 + R() * 60, a = 0.25 + R() * 0.75, i0 = Math.round(at * SR); for (let i = i0; i < Math.min(o.length, i0 + 5200); i++) { const t = (i - i0) / SR; o[i] += (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 1.53 * t)) * a * Math.exp(-t * d); } } return o; };
const crash = (k, seed) => { const dur = [0.45, 0.95, 1.7][k], o = F32(dur); mix(o, thump(150 - k * 25, 46 - k * 5, Math.min(dur, 0.45 + k * 0.12), seed, 0.8), 0, 1.0 + k * 0.25); mix(o, metal(dur, seed + 1, 14 + k * 9, 260 - k * 40), 0.002, 0.13 + k * 0.015); mix(o, crunch(dur, seed + 2, 5 + k * 1.5, 1300 + k * 250), 0, 1.7 + k * 0.3); if (k) mix(o, glass(dur, seed + 3, k * 26), 0.05, 0.05 + k * 0.025); if (k > 1) mix(o, metal(0.5, seed + 9, 9, 500), 0.55, 0.04); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * 1.5); return fadeOut(peakTo(o, 0.95), 0.08); };
const doorSlam = (close) => { const o = F32(0.42), R = rng(close ? 5 : 6), b = biquad('bp', 2700, 1.4); const click = (at, g) => { for (let i = 0; i < 420; i++) o[Math.round(at * SR) + i] += b((R() * 2 - 1) * Math.exp(-i / 60)) * g; }; if (close) { mix(o, thump(230, 92, 0.24, 8, 2.2), 0.02, 0.8); mix(o, metal(0.25, 81, 9, 260, 1900), 0.02, 0.13); click(0.024, 2.6); click(0.075, 1.6); } else { click(0.0, 1.3); click(0.055, 0.9); mix(o, thump(120, 80, 0.16, 9, 0.5), 0.05, 0.35); } return fadeOut(peakTo(o, 0.8), 0.05); };
const starter = () => { const o = F32(0.95), R = rng(71), b = biquad('bp', 420, 1.2), c = biquad('bp', 1500, 1.5); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, on = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.1), chug = 0.55 + 0.45 * Math.max(0, Math.sin(TAU * 8.2 * t)) ** 2; ph += (238 + 26 * Math.sin(TAU * 8.2 * t)) / SR; const s = 2 * (ph % 1) - 1; o[i] = (b(s) * 1.4 + c(s) * 0.7 + c(R() * 2 - 1) * 0.12) * chug * on * Math.min(1, t * 40); } return fadeOut(peakTo(o, 0.75), 0.05); };
const hiss = (dur, f, seed) => { const R = rng(seed), o = F32(dur), b = biquad('bp', f, 0.7), h = biquad('hp', 700); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = h(b(R() * 2 - 1)) * Math.min(1, t * 60) * Math.exp(-t * 4 / dur); } return fadeOut(peakTo(o, 0.7)); };
// ayak sesi: topuk + taban sürtünmesi; yüzeye göre
const step = (surf, seed) => {
  const R = rng(seed * 97 + 5), o = F32(0.19), S = { tas: [2300, 0.55, 1, 0.42], cim: [3400, 0.2, 0.25, 1], fayans: [3300, 0.4, 1.2, 0.22] }[surf], hb = biquad('bp', S[0] * (0.85 + R() * 0.3), 1.1), sb = biquad('bp', surf === 'cim' ? 3600 + R() * 900 : 2500 + R() * 1200, 0.8), lb = biquad('lp', 300), toe = 0.052 + R() * 0.02; let g = 0;
  for (let i = 0; i < o.length; i++) { const t = i / SR, h = Math.exp(-t * 210), n = R() * 2 - 1, w = Math.max(0, t - toe), sc = w > 0 ? Math.min(1, w * 150) * Math.exp(-w * 60) : 0; if (surf === 'cim') { if (R() < 0.02) g = R(); g *= 0.99; } else g = 1; o[i] = hb(n * h) * S[2] * 1.5 + lb(n * Math.exp(-t * 60)) * S[1] * 2.2 + Math.sin(TAU * 82 * t) * Math.exp(-t * 55) * S[1] * 0.5 + sb(n * sc * g) * S[3] * 0.55 + (surf === 'cim' ? sb(n * Math.exp(-t * 30) * g) * 0.9 : 0); } return fadeOut(peakTo(o, 0.8), 0.03);
};
const cloth = () => { const R = rng(301), o = F32(0.22), b = biquad('bp', 900, 0.6); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = b(R() * 2 - 1) * Math.sin(Math.PI * Math.min(1, t / 0.2)) ** 2; } return peakTo(o, 0.5); };
const land = () => { const o = F32(0.26); mix(o, thump(120, 58, 0.22, 303, 1.2), 0, 1); mix(o, step('tas', 9), 0.0, 0.7); mix(o, step('tas', 10), 0.028, 0.6); return fadeOut(peakTo(o, 0.8), 0.04); };
const ball = () => { const o = thump(210, 120, 0.16, 305, 0.7); return fadeOut(peakTo(o, 0.7), 0.04); };

// ---------------------------------------------------------------- çalgı: mızraplı tel (bağlama tınısı)
function pluck(f, dur = 0.9, seed = 1, bright = 0.6) {
  const R = rng(seed), o = F32(dur); for (const [det, g] of [[1, 1], [1.004, 0.7], [0.5, 0.35]]) { const N = SR / (f * det), n = Math.floor(N - 0.5), fr = N - 0.5 - n, d = new Float32Array(n + 1); let lp = 0; for (let i = 0; i <= n; i++) { const x = R() * 2 - 1; lp += (x - lp) * (0.25 + bright * 0.6); d[i] = lp; } const pk = Math.floor(n * 0.13); const e = d.map((v, i) => v - d[(i + pk) % (n + 1)]); let p = 0, y1 = 0; const dec = Math.pow(0.001, 1 / (f * det * dur * 1.1)); for (let i = 0; i < o.length; i++) { const a = e[p], b = e[(p + 1) % (n + 1)], s = a * (1 - fr) + b * fr; o[i] += a * g; e[p] = (s * 0.52 + y1 * 0.48) * dec; y1 = s; p = (p + 1) % (n + 1); } }
  const bd = biquad('bp', 420, 1.2); for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.8 + bd(o[i]) * 0.7; return fadeOut(o, 0.06);
}
// notalar: [zaman, frekans, süre, şiddet]
const tune = (dur, notes, seed = 7) => { const o = F32(dur); notes.forEach(([t, f, d, g], i) => mix(o, pluck(f, d, seed + i, 0.7), t, g ?? 1)); return fadeOut(peakTo(o, 0.8), 0.1); };
const bell = (dur, parts) => { const o = F32(dur); for (const [at, f, g, d] of parts) for (let i = Math.round(at * SR); i < o.length; i++) { const t = i / SR - at; o[i] += (Math.sin(TAU * f * t + 1.4 * Math.exp(-t * 9) * Math.sin(TAU * f * 2.01 * t)) + 0.25 * Math.sin(TAU * f * 3.01 * t) * Math.exp(-t * 6)) * g * Math.exp(-t * d) * Math.min(1, t * 500); } return fadeOut(peakTo(o, 0.7), 0.1); };
const uiClick = () => { const o = F32(0.05), R = rng(5), b = biquad('bp', 2600, 2); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = b((R() * 2 - 1) * Math.exp(-t * 300)) + Math.sin(TAU * 1250 * t) * Math.exp(-t * 170) * 0.35; } return peakTo(o, 0.5); };

// ---------------------------------------------------------------- hayvanlar
const glide = (dur, fs, amps, form, seed, breath = 0.1, sr = SR) => { // fs: [t, Hz]…; form: [t, F1, F2]…
  const R = rng(seed), o = F32(dur, sr), at = (T, t, k) => { let i = 0; while (i < T.length - 2 && t > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0] || 1))); return a[k] + (b[k] - a[k]) * u; }; let ph = 0, f1, f2, f3;
  for (let i = 0; i < o.length; i++) { const t = i / o.length; if (i % 96 === 0) { const s1 = f1, s2 = f2, s3 = f3; f1 = morph(s1, at(form, t, 1), 5, sr); f2 = morph(s2, at(form, t, 2), 7, sr); f3 = morph(s3, at(form, t, 2) * 1.8, 7, sr); } ph += at(fs, t, 1) * (1 + 0.012 * Math.sin(TAU * 27 * i / sr)) / sr; const u = ph % 1, g = u < 0.6 ? Math.sin(Math.PI * u / 0.6) : -0.35, x = (g + (R() * 2 - 1) * breath) * at(amps, t, 1); o[i] = f1.go(x) + f2.go(x) * 0.8 + f3.go(x) * 0.35; } return fadeOut(peakTo(o, 0.8), 0.02, sr);
};
// durumunu koruyarak frekansı değişen bant süzgeci
function morph(f, hz, q, sr) { const w = TAU * Math.min(hz, sr * 0.45) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; f ??= { x1: 0, x2: 0, y1: 0, y2: 0, go(x) { const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; } }; f.b = al / a0; f.a1 = -2 * Math.cos(w) / a0; f.a2 = (1 - al) / a0; return f; }
const bark = (k) => { const p = [330, 420, 240][k], one = glide(0.2, [[0, p], [0.25, p * 1.75], [1, p * 0.7]], [[0, 0], [0.07, 1], [0.5, 0.7], [1, 0]], [[0, 550, 1250], [0.3, 900, 1700], [1, 480, 1100]], 400 + k, 0.7), o = F32(k === 1 ? 0.85 : 0.6); mix(o, one, 0, 1); mix(o, one, 0.29, 0.85); if (k === 1) mix(o, one, 0.6, 0.9); return peakTo(o, 0.85); };
const meow = (k) => glide(0.62 + k * 0.18, [[0, 480 + k * 60], [0.3, 720 + k * 50], [0.75, 640], [1, 430]], [[0, 0], [0.12, 0.8], [0.5, 1], [1, 0]], [[0, 450, 2300], [0.35, 1100, 1900], [0.7, 900, 1400], [1, 420, 950]], 420 + k, 0.12);
const chirp = (k) => { const R = rng(500 + k * 13), dur = 0.5 + R() * 0.7, o = F32(dur), n = 2 + Math.floor(R() * 5); let t0 = 0; for (let j = 0; j < n; j++) { const L = 0.045 + R() * 0.07, f0 = 3300 + R() * 1700, f1 = f0 + (R() - 0.35) * 1900, tr = R() < 0.35 ? 55 : 0; let ph = 0; for (let i = 0; i < L * SR; i++) { const u = i / (L * SR), q = Math.round(t0 * SR) + i; if (q >= o.length) break; ph += (f0 + (f1 - f0) * u + 320 * Math.sin(Math.PI * u)) / SR; o[q] += (Math.sin(TAU * ph) + 0.18 * Math.sin(TAU * 2 * ph)) * Math.sin(Math.PI * u) ** 0.8 * (tr ? 0.6 + 0.4 * Math.sin(TAU * tr * i / SR) : 1); } t0 += L + 0.03 + R() * 0.09; } return peakTo(o, 0.6); };
const crow = (k) => glide(0.42, [[0, 420 + k * 40], [0.3, 520], [1, 380]], [[0, 0], [0.1, 1], [0.7, 0.8], [1, 0]], [[0, 1000, 1900], [0.4, 1450, 2300], [1, 1000, 1700]], 540 + k, 1.4);
const coo = () => { const o = F32(1.5); for (const [t, d, f] of [[0, 0.28, 330], [0.36, 0.62, 400], [1.05, 0.34, 335]]) { const n = Math.round(d * SR); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; ph += (f + 45 * Math.sin(Math.PI * u)) / SR; o[Math.round(t * SR) + i] += (Math.sin(TAU * ph) + 0.25 * Math.sin(TAU * 2 * ph)) * Math.sin(Math.PI * u) * (0.75 + 0.25 * Math.sin(TAU * 24 * i / SR)); } } return peakTo(o, 0.5); };

// ---------------------------------------------------------------- ortam
const AMB_SR = 11025;
const cityBed = (night, seed) => { const sr = AMB_SR, sec = 9, n = sec * sr, R = rng(seed), lo = biquad('lp', 130, 0.7, sr), mid = biquad('bp', 420, 0.5, sr), hi = biquad('bp', 1400, 0.6, sr), pass = []; for (let k = 0; k < (night ? 2 : 6); k++) pass.push([R(), 0.03 + R() * 0.06, 0.4 + R()]); const env = new Float32Array(n); for (let i = 0; i < n; i++) { if (i % 32) { env[i] = env[i - 1]; continue; } let g = 0; for (const [c, wd, a] of pass) { let d = Math.abs(i / n - c); d = Math.min(d, 1 - d); g += a * Math.exp(-(d * d) / (wd * wd)); } env[i] = g; } return level(ring(noise(n, R), (x, i) => lo(x) * (2.2 + 0.5 * Math.sin(TAU * i / n * 3)) + mid(x) * (0.38 + env[i] * 0.42) + hi(x) * (0.05 + env[i] * 0.1)), 0.15); };
const crickets = () => { const sr = SR, sec = 3.2, o = F32(sec); for (const [f, r, ph, a] of [[4350, 2.5, 0, 1], [4720, 1.875, 0.4, 0.6], [4080, 3.125, 0.7, 0.45]]) for (let i = 0; i < o.length; i++) { const t = i / sr, c = (t * r + ph) % 1, e = c < 0.42 ? Math.max(0, Math.sin(TAU * 21 * c / 0.42 * 0.42)) * Math.sin(Math.PI * c / 0.42) : 0; o[i] += Math.sin(TAU * f * t) * e * a; } return level(o, 0.1); };
// yankı: sokak (kısa) ve istasyon (uzun)
function impulse(sec, seed, lpf, sr = SR) { const R = rng(seed), o = F32(sec, sr), b = biquad('lp', lpf, 0.6, sr), h = biquad('hp', 180, 0.7, sr); for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] = h(b(R() * 2 - 1)) * Math.pow(1 - t / sec, 1.5) * Math.exp(-t * 5.5 / sec); } for (let k = 0; k < 7; k++) { const at = Math.round((0.006 + R() * 0.05) * sr); o[at] += (R() < 0.5 ? -1 : 1) * 0.6; } return level(o, 0.05, 0.9); }

// ad → [üreteç…]; dizi = çeşitlemeler. Sıra önemli: ilk gerekenler önce üretilir
const V = (n, f) => Array.from({ length: n }, (_, i) => () => f(i));
const BANK = {
  tik: V(1, uiClick), adim_tas: V(5, (i) => step('tas', i + 1)), dur: V(1, () => cloth()), inis: V(1, land),
  city: [() => cityBed(false, 601)], wind: V(1, wind),
  p800: V(1, () => engine(820, { load: 0.35 })), p2000: V(1, () => engine(2000)), p3600: V(1, () => engine(3600, { load: 0.8 })), p5600: V(1, () => engine(5600, { load: 1 })),
  roll: V(1, roll), skid: V(1, skid), door_o: V(1, () => doorSlam(false)), door_c: V(1, () => doorSlam(true)), starter: V(1, starter),
  d700: V(1, () => engine(700, { diesel: true, load: 0.4, len: 1.4 })), d1500: V(1, () => engine(1500, { diesel: true })), d2600: V(1, () => engine(2600, { diesel: true, load: 0.9 })),
  horn: V(1, () => hornLoop([412, 516])), horn2: V(1, () => hornLoop([358, 446])), hornbus: V(1, () => hornLoop([232, 292, 348], true)),
  crash0: V(2, (i) => crash(0, 101 + i * 7)), crash1: V(2, (i) => crash(1, 131 + i * 7)), crash2: V(1, () => crash(2, 161)),
  air: V(1, () => hiss(0.55, 2600, 91)), bump: V(1, () => peakTo(mix(F32(0.24), thump(240, 105, 0.2, 306, 3.2), 0, 1), 0.8)), ball: V(1, ball),
  adim_cim: V(4, (i) => step('cim', i + 1)), adim_fayans: V(4, (i) => step('fayans', i + 1)),
  coin: V(1, () => bell(0.5, [[0, 1568, 0.7, 14], [0.07, 2093, 0.9, 9]])), al: V(1, () => tune(1.1, [[0, 293.7, 0.5], [0.11, 440, 0.5], [0.22, 587.3, 0.85]])),
  bitti: V(1, () => tune(2.3, [[0, 440, 0.4], [0.13, 523.3, 0.4], [0.26, 587.3, 0.4], [0.39, 659.3, 0.5], [0.6, 587.3, 0.4], [0.73, 659.3, 0.5], [0.9, 880, 1.3, 1.1], [0.9, 440, 1.3, 0.8]])), olmadi: V(1, () => tune(1.5, [[0, 440, 0.4], [0.2, 392, 0.4], [0.4, 349.2, 0.4], [0.6, 293.7, 0.9]])), nokta: V(1, () => bell(0.45, [[0, 988, 0.8, 12], [0.06, 1319, 0.6, 10]])), topla: V(1, () => tune(0.5, [[0, 587.3, 0.45]])), semt: V(1, () => tune(1.7, [[0, 220, 1.3, 0.8], [0.05, 293.7, 1.3, 0.8], [0.1, 440, 1.4, 0.8]])),
  bark: V(3, bark), meow: V(2, meow), kus: V(6, chirp), karga: V(2, crow), guvercin: V(1, coo),
  ray: V(1, railRumble), whine: V(1, motorWhine), squeal: V(1, brakeSqueal), clack: V(1, () => { const o = F32(0.3); for (const t of [0, 0.075]) { mix(o, thump(170, 90, 0.12, 43, 1.2), t, 0.8); mix(o, metal(0.14, 44, 7, 500, 2600), t, 0.07); } return fadeOut(peakTo(o, 0.8)); }),
  kapi: V(1, () => { const o = F32(1.0); mix(o, hiss(0.45, 1900, 92), 0, 0.7); mix(o, thump(120, 70, 0.2, 93, 0.8), 0.62, 0.7); return peakTo(o, 0.6); }), gong: V(1, () => bell(2.0, [[0, 784, 0.9, 2.6], [0.42, 659.3, 0.9, 2.4], [0.84, 523.3, 1, 2.0]])), uyari: V(1, () => bell(0.72, [[0, 1175, 0.6, 22], [0.22, 1175, 0.6, 22], [0.44, 1175, 0.6, 18]])),
  night: [() => cityBed(true, 611)], cricket: V(1, crickets),
};
return { SR, AMB_SR, BANK, impulse, level, morph, rng };
}
