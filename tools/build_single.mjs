// Tüm oyunu tek bir HTML dosyasında toplar: çift tıklayınca (file://) sunucusuz çalışır.
// Kod esbuild ile tek modüle paketlenir; harita verisi gzip + base64 olarak gömülür ve
// oyunun data/ istekleri bu gömülü veriden karşılanır (açılırken DecompressionStream ile açılır).
//
//   node tools/build_single.mjs [çıktı.html]      (varsayılan: dist/gecioren.html)
//
// Gerekenler: Node 18+, ilk çalıştırmada esbuild'i indirmek için npm erişimi.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAME = join(ROOT, 'game');
const OUT = resolve(process.argv[2] || join(ROOT, 'dist', 'gecioren.html'));

// 1) kod: "three" ve "three/addons/*" yollarını vendored kopyaya yönlendirip paketle
const tmp = mkdtempSync(join(tmpdir(), 'gecioren-'));
const tsconfig = join(tmp, 'tsconfig.json');
writeFileSync(tsconfig, JSON.stringify({ compilerOptions: { baseUrl: GAME, paths: { three: ['lib/three.module.js'], 'three/addons/*': ['lib/addons/*'] } } }));
let js;
try {
  js = execFileSync('npx', ['--yes', 'esbuild@0.28.2', join(GAME, 'js', 'main.js'), '--bundle', '--format=esm', '--target=es2022',
    '--minify', '--legal-comments=inline', '--charset=utf8', '--tsconfig=' + tsconfig], { maxBuffer: 256 << 20, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
} finally { rmSync(tmp, { recursive: true, force: true }); }
// satır içi <script> içinde betiği erken kapatabilecek dizileri etkisizleştir
js = js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

// 2) veri: her dosya gzip + base64
const data = {};
let raw = 0;
for (const f of readdirSync(join(GAME, 'data')).sort()) {
  const b = readFileSync(join(GAME, 'data', f)); raw += b.length;
  data[f] = gzipSync(b, { level: 9 }).toString('base64');
}
const shim = `(() => {
  const D = ${JSON.stringify(data)};
  const real = window.fetch.bind(window);
  window.fetch = (u, o) => {
    const m = typeof u === 'string' && /(?:^|\\/)data\\/([\\w.]+)$/.exec(u);
    if (!m) return real(u, o);
    const s = D[m[1]]; delete D[m[1]]; // her dosya bir kez istenir: belleği boşalt
    if (s === undefined) return Promise.resolve(new Response('', { status: 404 }));
    const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    return Promise.resolve(new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))));
  };
  if (typeof DecompressionStream === 'undefined') addEventListener('DOMContentLoaded', () => {
    const t = document.getElementById('loadtxt'); if (t) t.textContent = "Bu tarayıcı çok eski: Chrome, Edge, Firefox ya da Safari'nin güncel sürümüyle aç.";
  });
})();`;

// 3) sayfa: stil satır içine, içe aktarma haritası ve dış betik yerine gömülü kod
let html = readFileSync(join(GAME, 'index.html'), 'utf8');
const css = readFileSync(join(GAME, 'style.css'), 'utf8');
const swap = (from, to) => { if (!html.includes(from)) throw new Error('index.html içinde bulunamadı: ' + from); html = html.replace(from, () => to); };
swap('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`);
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\n?/, '');
swap('<script type="module" src="js/main.js"></script>', `<script>\n${shim}\n</script>\n<script type="module">\n${js}</script>`);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
const mb = (n) => (n / 1e6).toFixed(2) + ' MB';
console.log(`${OUT}\n  toplam ${mb(Buffer.byteLength(html))} · kod ${mb(Buffer.byteLength(js))} · veri ${mb(raw)} → gömülü ${mb(Object.values(data).reduce((a, s) => a + s.length, 0))}`);
