// Bundle budget check. Initial = what index.html loads before Start is tapped (no worker). No WASM may ship at all.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dist = path.resolve('dist');
const BUDGET_INITIAL_GZIP = 150 * 1024;
const BUDGET_WORKER_GZIP = 60 * 1024; // documented in README; the Tonic Engine (hz client) worker is ~2.3 KB gzip
const gz = (f) => zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length;
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((m) => m[1]);
const initial = refs.map((r) => ({ file: r, gzip: gz(path.join(dist, r)) }));
const htmlGzip = zlib.gzipSync(html, { level: 9 }).length;
const initialTotal = initial.reduce((a, b) => a + b.gzip, htmlGzip);

const all = fs.readdirSync(path.join(dist, 'assets'));
const wasm = all.filter((f) => f.endsWith('.wasm')).map((f) => ({ file: f, gzip: gz(path.join(dist, 'assets', f)) }));
const worker = all.filter((f) => f.startsWith('hz.worker')).map((f) => ({ file: f, gzip: gz(path.join(dist, 'assets', f)) }));

console.log('Initial load (gzip):');
console.log(`  index.html            ${kb(htmlGzip)}`);
initial.forEach((i) => console.log(`  ${i.file.padEnd(36)} ${kb(i.gzip)}`));
console.log(`  TOTAL                 ${kb(initialTotal)}  (budget ${kb(BUDGET_INITIAL_GZIP)})`);
console.log('Lazy, loaded on the first Start (gzip):');
worker.forEach((i) => console.log(`  ${i.file.padEnd(36)} ${kb(i.gzip)}  (budget ${kb(BUDGET_WORKER_GZIP)})`));
wasm.forEach((i) => console.log(`  ${i.file.padEnd(36)} ${kb(i.gzip)}  (should not be here)`));

let bad = false;
if (initialTotal > BUDGET_INITIAL_GZIP) { console.error('FAIL: initial bundle over budget'); bad = true; }
if (worker.some((w) => w.gzip > BUDGET_WORKER_GZIP)) { console.error('FAIL: pitch worker over budget'); bad = true; }
if (wasm.length) { console.error('FAIL: a .wasm file is in the build; the Tonic Engine has none'); bad = true; }
process.exit(bad ? 1 : 0);
