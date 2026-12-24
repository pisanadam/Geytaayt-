// Seslendirme planı: hangi ses hangi sözleri hangi tonda okuyacak. Çıktı, konuşma üretimine (Speko → google-tts:gemini-3.8-flash-lite-tts) verilecek parti listesidir.
//   node tools/voices_plan.mjs plan.json
// Her parti tek istekte okutulur (sözler boş satırla ayrılır); tools/build_voices.py sesleri söz söz keser ve paketler.
import { readFileSync, writeFileSync } from 'node:fs';
import * as W from '../game/js/lines.js';

const hoodLabel = (h) => (/mah(allesi|\.)?$/i.test(h.n) ? h.n : h.n + ' Mahallesi'); // hoods.js ile aynı
const { L, SW, SOFT } = W, meta = JSON.parse(readFileSync(new URL('../game/data/meta.json', import.meta.url), 'utf8')), ST = meta.metro.st.map((s) => s.n), HOODS = [...new Set(meta.hoods.map(hoodLabel))];
export const VOICE = { m1: 'Fenrir', m2: 'Zubenelgenubi', f1: 'Sulafat', f2: 'Zephyr', o: 'Algenib', g: 'Gacrux', k1: 'Leda', k2: 'Autonoe', c1: 'Alnilam', c2: 'Orus', a: 'Erinome', kadir: 'Charon', sule: 'Kore', rifat: 'Sadaltager', nejat: 'Algieba' };
const WHO = { m1: 'otuzlu yaşlarda Ankaralı bir adam', m2: 'kırklı yaşlarda Ankaralı bir esnaf', f1: 'kırklı yaşlarda Ankaralı bir kadın', f2: 'yirmili yaşlarda Ankaralı bir genç kadın', o: 'yetmiş yaşında, sesi yıpranmış Ankaralı bir dede', g: 'yetmiş yaşında, sesi titrek Ankaralı bir nine', k1: 'sekiz yaşında yaramaz bir erkek çocuk', k2: 'yedi yaşında neşeli bir kız çocuğu', c1: 'sert ve otoriter bir Türk polis memuru', c2: 'genç ve gergin bir Türk polis memuru', a: 'metro istasyonunda anons yapan sakin bir kadın', kadir: 'otuz beş yaşında, tok sesli, ağırbaşlı Ankaralı bir dolmuş şoförü', sule: 'yirmi sekiz yaşında, zeki, kendinden emin, hafif alaycı Ankaralı bir kadın', rifat: 'altmış beş yaşında, sesi kalın ve yorgun, babacan Ankaralı bir demirci ustası', nejat: 'elli yaşında, kibirli, şımarık bir müteahhit' };
const HOW = { sohbet: 'gibi, sokakta tanıdığıyla sohbet eder gibi doğal ve rahat konuş', kizgin: 'gibi, çok sinirlenmiş, bağırarak kavga eder gibi konuş', korku: 'gibi, korkmuş, panik içinde ve canı yanmış gibi bağır', yol: 'gibi, yol tarif eder gibi yardımsever ve net konuş', satis: 'gibi, sokakta mal satar gibi yüksek sesle ve neşeyle seslen', oyun: 'gibi, sokakta oynarken arkadaşlarına seslenir gibi konuş', polis: 'gibi, kaçan şüpheliye bağırır gibi konuş', anons: 'gibi, açık ve ölçülü konuş', laf: 'gibi, sokakta karşısındakine laf atar gibi canlı konuş', sahne: 'gibi, bir filmde arkadaşıyla dertleşir gibi doğal, içten ve sakin konuş', gergin: 'gibi, tehlike anında arkadaşını uyarır gibi telaşlı ve yüksek sesle konuş', panik: 'gibi, köşeye sıkışmış, telaşlı ve yüksek sesle konuş', olay: 'gibi, sokakta başına bir iş gelmiş gibi heyecanlı ve yüksek sesle konuş' };
export const PAUSE = 'Her satırdan sonra en az bir saniye sus; satırın içinde duraklama.';

const half = (a, k) => (a.length < 4 ? a : a.filter((_, i) => i % 2 === k)), P = [];
const put = (act, tone, ...sets) => { const seen = new Set(P.filter((b) => b.act === act).flatMap((b) => b.lines)); let b = null, n = 0; for (const t of sets.flat()) { if (seen.has(t)) continue; seen.add(t); if (!b || b.lines.length >= 38 || n + t.length > 950) { P.push(b = { id: `${act}_${tone}${P.filter((q) => q.act === act && q.tone === tone).length + 1}`, act, tone, voice: VOICE[act], how: `${WHO[act]} ${HOW[tone]}. ${PAUSE}`, lines: [] }); n = 0; } b.lines.push(t); n += t.length; } };
for (const [a, k] of [['m1', 0], ['m2', 1], ['f1', 0], ['f2', 1]]) {
  const h = (s) => half(s, k), men = a[0] === 'm', mine = Object.values(W.GIVERS).filter((g) => g[0] === a).map((g) => g[1]);
  put(a, 'sohbet', h(L.chat), h(L.tea), h(L.queue), h(L.phone), L.hello, L.night, h(L.bye), W.REPLIES, k ? [] : W.CLOUDY, mine);
  put(a, 'kizgin', men ? SW.fight : h(SW.fight), men ? SW.bump : h(SW.bump), ...['honk', 'near', 'hit', 'punch', 'car', 'win', 'steal', 'crash', 'talk'].map((q) => h(SW[q])), ...['fight', 'bump', 'honk', 'punch', 'car', 'win', 'crash', 'talk'].map((q) => h(SOFT[q])));
  put(a, 'korku', h(L.scare), h(L.hit), L.eject, h(SW.flee), SOFT.flee, W.PAIN);
  if (!k) put(a, 'yol', ST.map(W.metroLine), Object.keys(W.GIVERS).map(W.giverLine), W.WHERES);
}
put('m2', 'yol', HOODS.map(W.hoodLine)); put('m2', 'satis', L.simit, W.SIMIT.buy, W.SIMIT.poor, L.market); put('f1', 'satis', L.market);
for (const [a, k] of [['o', 0], ['g', 1]]) { put(a, 'sohbet', L.elder, half(L.chat, k), half(L.tea, k), L.hello, L.bye, W.REPLIES, Object.values(W.GIVERS).filter((g) => g[0] === a).map((g) => g[1])); put(a, 'kizgin', SW.old, L.scare.slice(0, 3), W.PAIN); }
for (const a of ['k1', 'k2']) put(a, 'oyun', L.kid, L.kidHello, W.KIDS);
for (const a of ['c1', 'c2']) { put(a, 'polis', ...Object.values(W.SAY).map((s) => s.map((t) => t.replace('{A}, ', '').replace(/^./, (c) => (t.startsWith('{A}') ? c.toLocaleUpperCase('tr') : c)))), W.PAIN); put(a, 'sohbet', W.COPL); }
put('c1', 'polis', W.CALLS);
put('a', 'anons', ST.map(W.nextStop), [ST[0], ST[ST.length - 1]].map(W.trainLine));
for (const a of ['m1', 'm2']) put(a, 'laf', Object.values(W.DRIVER), W.ASK.yaris); for (const a of ['f1', 'f2', 'o']) put(a, 'laf', W.ASK.taksi);
// hikâye: sözler story.js'deki [ad, söz, ses?] üçlülerinden ve S.say(ad, söz) çağrılarından okunur
const SRC = readFileSync(new URL('../game/js/story.js', import.meta.url), 'utf8').split('export class Story')[0], AD = { K: 'Kadir', Ş: 'Şule', R: 'Rıfat Abi', N: 'Nejat' }, ST2 = [];
for (const m of SRC.matchAll(/(?:\[|S\.say\()(K|Ş|R|N|'[^']+'), '([^']+)'(?:, '(\w+)')?/g)) { const who = AD[m[1]] || m[1].slice(1, -1); if (W.WHO[who]) ST2.push([m[3] || W.WHO[who], m[2], m[0].startsWith('S.say') || who === 'Yolcu' || m[2] === 'Bir grup daha geliyor!']); }
export const STORY = ST2;
for (const a of ['kadir', 'sule', 'rifat', 'nejat']) { const mine = ST2.filter((q) => q[0] === a); if (a !== 'nejat') put(a, 'sahne', mine.filter((q) => !q[2]).map((q) => q[1])); put(a, a === 'nejat' ? 'panik' : 'gergin', mine.filter((q) => a === 'nejat' || q[2]).map((q) => q[1]), a === 'kadir' || a === 'nejat' ? W.PAIN : []); }
const YAN = [...ST2.filter((q) => q[0].length < 3), ...W.CASH.map((q) => [q[2], q[1]]), ...Object.values(W.EVENT).map((q) => [q[2], q[1]])];
for (const a of ['f1', 'f2', 'o', 'm1', 'm2']) put(a, 'olay', YAN.filter((q) => q[0] === a).map((q) => q[1]));
export const PLAN = P;
if (process.argv[2]) { writeFileSync(process.argv[2], JSON.stringify(P, null, 1)); const n = P.reduce((s, b) => s + b.lines.length, 0), c = P.reduce((s, b) => s + b.lines.join('\n\n').length, 0); console.log(P.length + ' parti, ' + n + ' söz, ' + c + ' harf, yaklaşık $' + (c * 0.011 / 1000).toFixed(2)); }
