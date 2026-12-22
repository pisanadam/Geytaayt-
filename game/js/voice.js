// Türkçe konuşma sesi: yazıdan formant senteziyle üretilir. Türkçe yazıldığı gibi okunduğu için harf → ses birimi neredeyse birebirdir.
// synth.js gibi tek fonksiyondur; Worker içinde de çalışır.
export function voiceLib(S) {
  const SR = 16000, TAU = Math.PI * 2, HOP = 64;
  // ünlüler: F1, F2, F3 (yetişkin erkek)
  const V = { a: [710, 1240, 2500], e: [540, 1780, 2520], ı: [400, 1430, 2300], i: [300, 2180, 2900], o: [490, 900, 2380], ö: [440, 1480, 2240], u: [330, 830, 2260], ü: [300, 1720, 2160] };
  // ünsüzler: [süre ms, F1, F2, F3, ses şiddeti, gürültü şiddeti, gürültü Hz, gürültü Q]
  const C = {
    m: [70, 250, 1050, 2200, 0.42, 0, 0, 1], n: [62, 260, 1550, 2500, 0.42, 0, 0, 1], l: [58, 340, 1250, 2650, 0.6, 0, 0, 1], r: [40, 420, 1400, 1900, 0.38, 0.05, 2200, 1.2], y: [58, 285, 2150, 2900, 0.62, 0, 0, 1], v: [52, 300, 980, 2300, 0.42, 0.05, 3800, 0.6], ğ: [45, 0, 0, 0, 0.8, 0, 0, 1], h: [62, 0, 0, 0, 0.05, 0.3, 1600, 0.5],
    s: [96, 350, 1600, 2600, 0, 0.42, 5600, 1.6], z: [76, 300, 1600, 2600, 0.3, 0.28, 5400, 1.6], ş: [100, 350, 1800, 2500, 0, 0.5, 2900, 1.5], j: [80, 300, 1800, 2500, 0.3, 0.34, 2800, 1.5], f: [86, 320, 1100, 2300, 0, 0.18, 4300, 0.5],
  };
  // patlayıcılar: [kapanma ms, sesli mi, patlama Hz, patlama şiddeti, patlama ms, F2 yönü]
  const P = { p: [62, 0, 900, 0.3, 14, 850], b: [52, 1, 800, 0.16, 8, 850], t: [56, 0, 4200, 0.42, 18, 1750], d: [46, 1, 3800, 0.2, 9, 1750], k: [60, 0, 1900, 0.4, 24, 1900], g: [50, 1, 1700, 0.2, 13, 1900], ç: [52, 0, 3100, 0.5, 62, 1850], c: [44, 1, 2900, 0.3, 44, 1850] };
  const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
  const num = (n) => { if (!n) return 'sıfır'; let s = ''; if (n >= 1000) { const t = Math.floor(n / 1000); s += (t > 1 ? num(t) : '') + ' bin '; n %= 1000; } if (n >= 100) { const h = Math.floor(n / 100); s += (h > 1 ? ONES[h] : '') + ' yüz '; n %= 100; } return (s + TENS[Math.floor(n / 10)] + ' ' + ONES[n % 10]).trim(); };
  const clean = (t) => t.replace(/₺(\d+)/g, '$1 lira').replace(/(\d+),(\d+) ?km\b/g, '$1 virgül $2 kilometre').replace(/(\d+) ?km\b/g, '$1 kilometre').replace(/(\d+) ?m\b/g, '$1 metre').replace(/\d+/g, (d) => num(+d % 100000)).toLocaleLowerCase('tr').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u').replace(/[’'“”"]/g, '').replace(/w/g, 'v').replace(/q/g, 'k').replace(/x/g, 'ks');
  // yazı → 4 ms'lik parametre çerçeveleri
  function frames(text, sp, R) {
    const T = clean(text), F = [], ask = T.includes('?'), exc = T.includes('!'), k = sp.rate; const seg = (ms, f1, f2, f3, av, an, nf, nq, st = 0, sm = 0.34) => { const n = Math.max(1, Math.round(ms * k / 1000 * SR / HOP)); for (let i = 0; i < n; i++) F.push([f1, f2, f3, av, an, nf, nq, st, sm]); };
    const words = T.split(/([\s,.;:!?…]+)/); let v = V.e;
    for (const w of words) {
      if (!w) continue; if (/^[\s,.;:!?…]+$/.test(w)) { const g = /[.!?…]/.test(w) ? 190 : /[,;:]/.test(w) ? 130 : 0; if (g) seg(g, v[0], v[1], v[2], 0, 0, 0, 1); continue; }
      const ch = [...w]; let last = -1; ch.forEach((c, i) => { if (V[c]) last = i; });
      for (let i = 0; i < ch.length; i++) {
        const c = ch[i], nx = ch[i + 1], nv = V[nx] || V[ch[i + 2]] || v;
        if (V[c]) { v = V[c]; const st = i === last ? 1 : 0, dbl = nx === c || nx === 'ğ'; seg((st ? 98 : 72) * (dbl ? 1.35 : 1) * (0.9 + R() * 0.2), v[0], v[1], v[2], 1, sp.breath, 1800, 0.5, st); while (ch[i + 1] === c) { i++; if (last === i) last = i; seg(34, v[0], v[1], v[2], 1, sp.breath, 1800, 0.5, 1); } }
        else if (C[c]) { const q = C[c], end = i === ch.length - 1; const a = q[1] || nv[0], b = q[2] || nv[1], d = q[3] || nv[2]; if (c === 'r' && end) seg(75, 420, 1450, 2100, 0.12, 0.16, 2500, 1.2); else if (c === 'r') { seg(16, 400, 1400, 1900, 0.6, 0, 0, 1); seg(20, 360, 1400, 1800, 0.12, 0.02, 2200, 1); seg(12, 420, 1400, 1900, 0.6, 0, 0, 1); } else seg(q[0] * (ch[i - 1] === c ? 1.4 : 1), a, b, d, q[4], q[5], q[6], q[7]); }
        else if (P[c]) { const q = P[c]; seg(q[0] * (ch[i - 1] === c ? 0.8 : 1), 240, q[5], 2500, q[1] ? 0.2 : 0, 0, q[2], 1, 0, 0.5); seg(q[4], nv[0] * 0.7, (nv[1] + q[5]) / 2, nv[2], q[1] ? 0.35 : 0, q[3], q[2], c === 'p' || c === 'b' ? 0.7 : 1.5, 0, 0.9); if (!q[1] && V[nx]) seg(16, nv[0], nv[1], nv[2], 0.15, 0.16, 1700, 0.5); }
      }
    }
    seg(60, v[0], v[1], v[2], 0, 0, 0, 1);
    return { F, ask, exc };
  }
  // sp: { p: temel perde Hz, f: ses yolu oranı, old }
  function say(text, { p = 115, f = 1, old = false, seed = 1, loud = 0 } = {}) {
    const R = S.rng(seed), sp = { rate: (old ? 1.14 : 0.98) * (loud ? 1.08 : 1), breath: old ? 0.05 : f > 1.1 ? 0.035 : 0.018 }, { F, ask, exc } = frames(text, sp, R), n = F.length * HOP, o = new Float32Array(n);
    const jump = (exc ? 0.3 : 0.17) + loud * 0.1, base = p * (1 + (exc ? 0.12 : 0) + loud * 0.22), len = F.length;
    let ph = 0, a1 = 0, a2 = 0, a3 = 0, av = 0, an = 0, pit = base, jit = 1, N = null, nf0 = 0, prev = 0, tilt = 0; const y = new Float32Array(10); const co = [];
    const res = (k, hz, bw) => { const r = Math.exp(-Math.PI * bw / SR), c = -r * r, b = 2 * r * Math.cos(TAU * Math.min(hz, 7200) / SR); co[k] = [1 - b - c, b, c]; };
    for (let i = 0; i < len; i++) {
      const q = F[i], s = i ? q[8] : 1; a1 += (q[0] * f - a1) * s; a2 += (q[1] * f - a2) * s; a3 += (q[2] * f - a3) * s; av += (q[3] - av) * (q[8] > 0.4 ? 0.8 : 0.42); an += (q[4] - an) * (q[4] > an ? 0.75 : 0.5);
      const u = i / len, dec = 1.1 - 0.24 * u + (ask && u > 0.72 ? (u - 0.72) * 1.7 : 0), tp = base * dec * (1 + (q[7] ? jump : 0)); pit += (tp - pit) * 0.13; if (i % 3 === 0) jit = 1 + (R() - 0.5) * (old ? 0.035 : 0.014) + (old ? 0.02 * Math.sin(i * 0.13) : 0);
      const op = 1 + loud * 0.25; res(0, a1 * op, 70 + a1 * 0.05); res(1, a2, 90 + a2 * 0.02); res(2, a3, 150); res(3, 3500 * f, 260); res(4, 4600 * f, 400); if (q[5]) { if (q[5] !== nf0) { nf0 = q[5]; N = S.morph(N, nf0 * (0.7 + 0.3 * f), q[6], SR); } }
      for (let j = 0; j < HOP; j++) {
        ph += pit * jit / SR; if (ph >= 1) ph -= 1; const oq = 0.62, g = ph < oq ? 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, ph / (oq * 0.72))) * 1 - (ph > oq * 0.72 ? 1 - Math.cos(Math.PI / 2 * (ph - oq * 0.72) / (oq * 0.28)) : 0) * 1 : 0, nz = R() * 2 - 1, src = Math.max(0, g); let x = src - prev; prev = src; tilt += (x - tilt) * (0.62 + loud * 0.2); x = tilt * 5.2 * av + nz * 0.09 * av * sp.breath * 8 * src;
        for (let k = 0; k < 5; k++) { const [A, B, D] = co[k], v = A * x + B * y[k * 2] + D * y[k * 2 + 1]; y[k * 2 + 1] = y[k * 2]; y[k * 2] = v; x = v; }
        o[i * HOP + j] = x + (N && an > 0.003 ? N.go(nz) * an * 0.55 : 0);
      }
    }
    for (let i = n - 1; i > 0; i--) o[i] = o[i] - 0.55 * o[i - 1]; // dudak ışıması
    return S.level(o, 0.13, 0.92);
  }
  // kalabalık uğultusu: üst üste binen konuşmalar (döngü)
  function murmur(lines, k, voices) { const sec = 7, n = sec * SR, o = new Float32Array(n), R = S.rng(77 + k); for (let v = 0; v < voices; v++) { const fem = v & 1, a = say(Array.from({ length: 3 }, () => lines[Math.floor(R() * lines.length)].replace(/[!?]/g, '.')).join(' '), { p: fem ? 180 + R() * 50 : 95 + R() * 40, f: fem ? 1.17 : 0.96 + R() * 0.08, seed: 900 + v + k * 31 }), i0 = Math.floor(R() * n), g = 0.4 + R() * 0.6; for (let i = 0; i < Math.min(a.length, n); i++) o[(i0 + i) % n] += a[i] * g * Math.min(1, i / 400, (Math.min(a.length, n) - i) / 400); } return S.level(o, 0.13, 0.9); }
  return { SR, say, murmur, clean };
}
