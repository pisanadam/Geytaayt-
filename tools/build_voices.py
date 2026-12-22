#!/usr/bin/env python3
"""Seslendirme partilerini söz söz keser, düzeyini eşitler ve oyun paketini üretir: game/data/sesler.mp3 + sesler.json.

  node tools/voices_plan.mjs plan.json
  (her parti konuşma üretimine verilir; sonuçlar <klasör>/<parti>.wav olarak kaydedilir)
  python3 tools/build_voices.py plan.json <klasör> [--rapor]

sesler.mp3: art arda dizilmiş küçük mp3'ler. sesler.json: { ses: { söz: [bayt başı, bayt boyu, ms] } }; oyun yalnız çalacağı parçayı çözer.
Gerekenler: numpy, ffmpeg (libmp3lame), openai-whisper (kelime zamanları için; WHISPER=model dosyası verilebilir)
"""
import json, os, re, subprocess, sys, tempfile, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game', 'data') + '/'
H = .01


def read(p):
    w = wave.open(p); sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    return a.reshape(-1, w.getnchannels()).mean(1), sr


def energy(a, sr):
    h = int(sr * H); n = len(a) // h; e = 20 * np.log10(np.sqrt((a[:n * h].reshape(n, h) ** 2).mean(1)) + 1e-7)
    return np.convolve(e, np.ones(3) / 3, 'same')


def syl(t):  # okunuş süresi tahmini: hece + noktalama
    v = len(re.findall('[aeıioöuüâî]', t.lower().replace('İ', 'i'))); return .16 * max(1, v) + .06 + .22 * len(re.findall(r'[.!?,…]+ ', t))


def voiced(a, sr):
    """10 ms'lik adımlarla: periyodik (sesli) mi?"""
    N = int(sr * .04); h = int(sr * H); n = max(1, (len(a) - N) // h); x = np.lib.stride_tricks.sliding_window_view(np.pad(a, (0, N)), N)[::h][:n] * np.hanning(N); c = np.fft.irfft(np.abs(np.fft.rfft(x, 2 * N)) ** 2)[:, :N]; lo, hi = int(sr / 480), int(sr / 75)
    return c[:, lo:hi].max(1) > .42 * c[:, 0] + 1e-9


SAYI = {'19': 'on dokuz', '23': 'yirmi üç', '15': 'on beş', '50': 'elli', '100': 'yüz', '200': 'iki yüz', '300': 'üç yüz', '500': 'beş yüz', '1': 'bir'}


def norm(t): return re.sub('[^a-z]', '', re.sub(r'\d+', lambda k: SAYI.get(k[0], ''), t).replace('İ', 'i').replace('I', 'ı').lower().translate(str.maketrans('ığüşöçâîû', 'igusocaiu')))


def heard(d, b, a, sr):
    """Kelime zamanlı tanıma (yerel whisper); sonuç <parti>.json olarak saklanır."""
    p = f'{d}/{b}.json'
    if not os.path.exists(p) or os.path.getmtime(p) < os.path.getmtime(f'{d}/{b}.wav'):
        import whisper
        if not hasattr(heard, 'm'): heard.m = whisper.load_model(os.environ.get('WHISPER', 'turbo'), device='cpu')
        x = np.interp(np.arange(0, len(a), sr / 16000), np.arange(len(a)), np.convolve(a, np.hanning(5) / 2, 'same')).astype(np.float32)
        r = heard.m.transcribe(x, language='tr', word_timestamps=True, condition_on_previous_text=False, temperature=0, fp16=False, initial_prompt='Lan, ulan, be, hıyar, öküz, şerefsiz, simit, metro durağı.')
        json.dump([[w['word'].strip(), round(float(w['start']), 2), round(float(w['end']), 2)] for g in r['segments'] for w in g['words']], open(p, 'w'), ensure_ascii=False)
    return json.load(open(p))


def match(lines, W):
    """Beklenen metni duyulan metinle harf harf hizalar: her söz için duyulan zaman aralığı ve benzerlik."""
    A = []; La = []
    for i, t in enumerate(lines):
        for c in norm(t): A.append(c); La.append(i)
    B = []; T = []
    for w, x, y in W:
        q = norm(w)
        for k, c in enumerate(q): B.append(c); T.append(x + (y - x) * (k + .5) / len(q))
    n, m = len(A), len(B); D = np.zeros((n + 1, m + 1)); D[:, 0] = np.arange(n + 1); D[0] = np.arange(m + 1)
    eq = np.array([[0 if x == y else 1.4 for y in B] for x in A])
    for i in range(1, n + 1):
        for j in range(1, m + 1): D[i, j] = min(D[i - 1, j - 1] + eq[i - 1, j - 1], D[i - 1, j] + 1, D[i, j - 1] + 1)
    i, j = n, m; hit = [[] for _ in lines]
    while i and j:
        if D[i, j] == D[i - 1, j - 1] + eq[i - 1, j - 1]:
            if eq[i - 1, j - 1] == 0: hit[La[i - 1]].append(T[j - 1])
            i -= 1; j -= 1
        elif D[i, j] == D[i - 1, j] + 1: i -= 1
        else: j -= 1
    out = []
    for h, t in zip(hit, lines):
        k = len(h); h.sort()
        while len(h) > 4 and h[-1] - h[-2] > .6: h.pop()  # tek harf, araya giren fazladan bir kelimeye tutunmuş
        while len(h) > 4 and h[1] - h[0] > .6: h.pop(0)
        out.append((h[0], h[-1], k / len(norm(t))) if h else None)
    return out


def cut(a, sr, lines, W):
    """Sessizlikler aday sınırdır; hangi sessizliğin iki sözün arası olduğunu tanınan kelimelerin zamanı söyler."""
    e = energy(a, sr); top = np.percentile(e, 95); vo = voiced(a, sr); vo = np.pad(vo, (0, max(0, len(e) - len(vo))))[:len(e)]
    on = (e > top - 21) | (vo & (e > top - 27)); raw = []; i = 0  # nefes ve çıtırtı bu eşiğin altında kalır
    while i < len(on):
        j = i
        if on[i]:
            while j < len(on) and on[j]: j += 1
            if raw and i - raw[-1][1] < 6: raw[-1][1] = j
            else: raw.append([i, j])
        i = max(j, i + 1)
    word = lambda q: any(min(w[2] / H, q[1]) - max(w[1] / H, q[0]) > 8 for w in W)  # fısıltı gibi çıkan ama kelime olarak duyulan parça (“hassiktir”)
    ok = lambda q: (vo[q[0]:q[1]] & (e[q[0]:q[1]] > top - 20)).sum() >= 4 or ((e[q[0]:q[1]] > top - 14).sum() >= 5 and word(q))
    r2 = []  # zayıf parça: hemen öncekinin devamıysa ona eklenir, değilse nefestir
    for q in raw:
        if ok(q): r2.append(q)
        elif r2 and q[0] - r2[-1][1] < 17 and vo[q[0]:q[1]].sum() >= 3: r2[-1][1] = q[1]
    raw = r2
    for k, q in enumerate(raw):  # kısılan baş ve son harfleri geri al (en çok 0,14 sn, komşuya girmeden)
        lo = raw[k - 1][1] + 3 if k else 0; hi = raw[k + 1][0] - 3 if k + 1 < len(raw) else len(e); x, y = q
        while x > max(lo, q[0] - 14) and e[x - 1] > top - 36: x -= 1
        while y < min(hi, q[1] + 35) and e[y] > top - (36 if y < q[1] + 14 else 31): y += 1
        raw[k] = [x, y]
    W = [list(w) for w in W]  # tanıyıcı sessizliği kelimenin başına ya da sonuna katabiliyor: kelimeyi sese daralt
    for (_, i), (j, _) in zip(raw, raw[1:]):
        if j - i < 12: continue
        i *= H; j *= H
        for w in W:
            if w[1] < i + .02 and w[2] > j + .1 and i - w[1] < min(.3, w[2] - j): w[1] = j
            elif w[1] < i - .1 and w[2] > j - .02 and w[2] - j < min(.2, i - w[1]): w[2] = i
            elif i - .02 <= w[1] < j < w[2]: w[1] = j
            elif w[1] < i < w[2] <= j + .02: w[2] = i
    M = match(lines, W)
    for q in range(len(lines) - 1):  # iki söz bitişik söylenmişse duyulan sınırın en sessiz yerinden böl
        if not (M[q] and M[q + 1]): continue
        x, y = int((M[q][1] - .06) / H), int((M[q + 1][0] + .08) / H)
        for k, (i, j) in enumerate(raw):
            if i + 8 < x and y < j - 8: c = x + int(np.argmin(e[x:max(y, x + 1)])); raw[k:k + 1] = [[i, c], [c, j]]; break
    st = [q[0] for q in raw]; en = [q[1] for q in raw]; gaps = [(en[k], st[k + 1]) for k in range(len(raw) - 1)]; s0, s1 = st[0], en[-1]; n, m = len(lines), len(st); cut.raw = raw
    if m < n: return None, m, None
    want = np.array([syl(t) for t in lines]); want *= sum(en[k] - st[k] for k in range(m)) * H / want.sum()
    big = np.array([(j - i) * H for i, j in gaps] + [1.]); ref = np.median(np.sort(big)[::-1][:n]); INF = 1e9; D = np.full((n + 1, m + 1), INF); B = np.zeros((n + 1, m + 1), int); D[0, 0] = 0
    for q in range(1, n + 1):
        for r in range(q, m - (n - q) + 1):
            for p in range(max(q - 1, r - 9), r):
                x, y = st[p] * H, en[r - 1] * H; dur = y - x
                if D[q - 1, p] >= INF or not .2 < dur / want[q - 1] < 6: continue
                c = np.log(dur / want[q - 1]) ** 2 * .3 + sum(max(0, big[g] / ref - .75) for g in range(p, r - 1)) * .5 + (max(0, 1 - big[r - 1] / ref) * .4 if r < m else 0)
                if M[q - 1]: u, v, k = M[q - 1]; c += k * 4 * (max(0, x - u - .12) + max(0, v - y - .12) + .5 * max(0, u - x - .5) + .5 * max(0, y - v - .5))
                if D[q - 1, p] + c < D[q, r]: D[q, r] = D[q - 1, p] + c; B[q, r] = p
    if D[n, m] >= INF: return None, m, None
    r = m; seg = []
    for q in range(n, 0, -1): p = B[q, r]; seg.append((st[p] * H, en[r - 1] * H)); r = p
    cut.sc = [k[2] if k else 0 for k in M]; return seg[::-1], m, float(np.mean(cut.sc))


def level(x, sr):
    """Baş ve sonu yumuşatır, konuşma düzeyini eşitler."""
    f = int(sr * .012); x = x.copy(); x[:f] *= np.linspace(0, 1, f); x[-f * 2:] *= np.linspace(1, 0, f * 2)
    h = int(sr * .02); n = max(1, len(x) // h); r = np.sqrt((x[:n * h].reshape(n, h) ** 2).mean(1)); loud = np.sqrt((np.sort(r)[-max(1, int(n * .6)):] ** 2).mean()) + 1e-6
    x *= .16 / loud; p = np.abs(x).max()
    return np.tanh(x / .95) * .95 if p > .95 else x


def mp3(x, sr, tmp, k):
    w = f'{tmp}/{k}.wav'; o = f'{tmp}/{k}.mp3'
    with wave.open(w, 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '24k', '-write_xing', '0', '-id3v2_version', '0', o], check=True)
    return open(o, 'rb').read()


def SOHBET(plan): return {t for b in plan if b['id'] in ('m1_sohbet1', 'm2_sohbet1', 'f1_sohbet1', 'f2_sohbet1') for t in b['lines'][:26] if not t.startswith('Alo')}


def murmur(clips, seed, n=9, sec=10.):
    """Kalabalık uğultusu: sakin sohbet kayıtlarının üst üste, dairesel (dikişsiz dönen) karışımı. Başına ve sonuna sarmalanmış pay eklenir."""
    R = np.random.default_rng(seed); sr = clips[0][1]; N = int(sec * sr); o = np.zeros(N, np.float32); by = {}
    for x, s, act in clips: by.setdefault(act, []).append(x)
    acts = sorted(by)
    for v in range(n):  # her konuşan: aralıklı birkaç söz, kendi uzaklığında
        c = by[acts[(v + seed) % len(acts)]]; at = int(R.integers(N)); end = at + N; g = R.uniform(.35, 1)
        for k in R.permutation(len(c)):
            x = c[k]
            if at + len(x) > end: break
            np.add.at(o, np.arange(at, at + len(x)) % N, x * g); at += len(x) + int(sr * R.uniform(.25, 1.3))
    o *= .13 / np.sqrt((o ** 2).mean()); h = sr // 2; o = np.tanh(o * 1.2) / 1.2
    return np.concatenate([o[-h:], o, o[:sr]]), sr, sec


def main():
    plan = json.load(open(sys.argv[1])); d = sys.argv[2]; rep = '--rapor' in sys.argv; clips = []; bad = 0
    for b in plan:
        p = f"{d}/{b['id']}.wav"
        if not os.path.exists(p): print('YOK', b['id']); bad += 1; continue
        a, sr = read(p); W = heard(d, b['id'], a, sr); seg, m, c = cut(a, sr, b['lines'], W)
        if not seg: print('KESİLEMEDİ', b['id'], 'parça', m, 'söz', len(b['lines'])); bad += 1; continue
        odd = []
        rate = sum(y - x for x, y in seg) / sum(syl(t) for t in b['lines'])
        for t, (x, y), u in zip(b['lines'], seg, cut.sc):
            q = (y - x) / syl(t) / rate
            if not .4 < q < 2.2 or u < .7: odd.append(f'{t} [{x:.2f}-{y:.2f}] x{q:.2f} uyum {u:.2f} duyulan: {" ".join(w for w, i, j in W if i < y and j > x)}')
            clips.append((b['act'], t, level(a[max(0, int((x - .03) * sr)):int((y + .07) * sr)], sr), sr))
        gp = [seg[i + 1][0] - seg[i][1] for i in range(len(seg) - 1)]
        print(f"{b['id']}: {len(seg)} söz, {m} parça, uyum {c:.2f}, en kısa ara {min(gp or [0]):.2f}, hız {rate:.2f}", *(['\n   ? ' + o for o in odd]))
    if rep: return
    tmp = tempfile.mkdtemp(); idx = {}; blob = b''
    with ThreadPoolExecutor(4) as ex: enc = list(ex.map(lambda q: mp3(q[1][2], q[1][3], tmp, q[0]), enumerate(clips)))
    for (act, t, x, sr), m in zip(clips, enc): idx.setdefault(act, {})[t] = [len(blob), len(m), round(len(x) / sr * 1000)]; blob += m
    calm = [(x, sr, act) for act, t, x, sr in clips if act in ('m1', 'm2', 'f1', 'f2') and t in SOHBET(plan)]
    for k, name in enumerate(('murmur', 'murmur2')): x, sr, sec = murmur(calm, k); m = mp3(x, sr, tmp, name); idx.setdefault('_', {})[name] = [len(blob), len(m), round(len(x) / sr * 1000), sec]; blob += m
    open(OUT + 'sesler.mp3', 'wb').write(blob); json.dump(idx, open(OUT + 'sesler.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(clips), 'söz,', round(sum(len(q[2]) / q[3] for q in clips)), 'sn,', len(blob), 'bayt, eksik parti', bad)


main()
