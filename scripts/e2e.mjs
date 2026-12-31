// End-to-end check in a real Chromium with a fake microphone fed from WAV files.
// Usage: node scripts/make-fixtures.mjs fixtures && node scripts/e2e.mjs fixtures [screenshots-dir]
// Needs Playwright with a Chromium build (not a runtime dependency of the app). Set E2E_URL to test a deployed site.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const fixtures = path.resolve(process.argv[2] ?? 'fixtures');
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const PORT = 4174, URL = process.env.E2E_URL ?? `http://127.0.0.1:${PORT}/`;
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
const ok = (m) => console.log('ok  ', m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = process.env.E2E_URL ? { kill() {} } : spawn('node', ['scripts/serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
process.on('exit', () => server.kill());
for (let i = 0; i < 50; i++) { try { if ((await fetch(URL)).ok) break; } catch { /* starting */ } await sleep(200); }

async function open(file, setup) {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(fixtures, file)}`, '--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'] });
  if (setup) await context.addInitScript(setup);
  const page = await context.newPage();
  const requests = [], errors = [];
  page.on('request', (r) => requests.push(r.url().replace(URL, '/')));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  return { browser, page, requests, errors };
}
const readout = async (page) => (await page.locator('.readout').innerText()).replace(/\s+/g, ' ');
/** Waits for a matching reading, then lets it settle (as a player would) and reads again. */
async function waitFor(page, re, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (re.test(await readout(page))) { await sleep(800); return readout(page); } await sleep(150); }
  return readout(page);
}
const stringMode = (id) => `localStorage.setItem('moshly-hz:settings:v1', JSON.stringify({ tuningId: '${id}' }))`;

/* 1. Chromatic, A2 in tune */
{
  const { browser, page, requests, errors } = await open('a2-110.wav');
  const csp = (await page.request.get(URL)).headers()['content-security-policy'] ?? '';
  if (/unsafe-eval/.test(csp) || !/script-src 'self'/.test(csp)) fail('page CSP is not strict: ' + csp); else ok('page CSP is strict (no eval)');
  if (requests.some((u) => /wasm|worker/.test(u))) fail('engine loaded before Start'); else ok('engine is lazy (not loaded before Start)');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Start tuning' }).click();
  const t = await waitFor(page, /110\.\d Hz/);
  console.log('     first reading after', Date.now() - t0, 'ms:', t);
  if (!/^110\.[01]\s*Hz$/.test((await page.locator('.hz').innerText()).trim())) fail('A2 not read as 110.0 Hz: ' + t); else ok('A2 read as 110.0 Hz');
  if (!/In tune/.test(t) || !/Note A2/i.test(t) || !/Octave 2/i.test(t)) fail('note/octave/in-tune wrong: ' + t); else ok('note A2, octave 2, in tune');
  if (!/Signal \d+%/i.test(t)) fail('no signal %'); else ok('signal quality shown as %: ' + /Signal (\d+%)/i.exec(t)[1]);
  const all = await page.locator('body').innerText();
  if (/\bdB\b/i.test(all)) fail('the page shows dB'); else ok('no dB anywhere on the page');
  if (shots) await page.screenshot({ path: path.join(shots, '1-chromatic-a2.png') });
  const before = requests.length; await sleep(1500);
  if (requests.slice(before).length) fail('network requests while tuning: ' + requests.slice(before)); else ok('zero network requests while tuning');
  if (errors.length) fail('console errors: ' + errors.join(' | '));
  await browser.close();
}

/* 2. Screenshot case: 126 Hz = B2 +35 cents */
{
  const { browser, page } = await open('b2-126.wav');
  await page.getByRole('button', { name: 'Start tuning' }).click();
  const t = await waitFor(page, /12[56]\.\d Hz/);
  if (!/126\.0 Hz/.test(t) || !/\+35 cents/.test(t) || !/Tune down/.test(t)) fail('126 Hz case: ' + t); else ok('126.0 Hz → B2 +35 cents, tune down');
  if (shots) await page.screenshot({ path: path.join(shots, '2-chromatic-126hz.png') });
  await browser.close();
}

/* 3. Guitar strings: tint colours */
for (const [file, tint, label] of [['a2-110.wav', 'in', 'green'], ['a2-close.wav', 'close', 'yellow'], ['b2-126.wav', 'off', 'red']]) {
  const { browser, page } = await open(file, stringMode('gtr-std'));
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await waitFor(page, /Hz .*cents/);
  await sleep(600);
  const got = await page.evaluate(() => document.documentElement.dataset.tint);
  const active = await page.locator('.string.on small').allInnerTexts();
  if (got !== tint) fail(`${file}: background ${got}, expected ${tint}`); else ok(`guitar mode ${file}: full-screen background ${label}, active string ${active.join(',')}`);
  if (shots) await page.screenshot({ path: path.join(shots, `3-guitar-${label}.png`) });
  await browser.close();
}

/* 4. 5-string bass low B */
{
  const { browser, page } = await open('b0-30.87.wav', stringMode('bass-5'));
  await page.getByRole('button', { name: 'Start tuning' }).click();
  const t = await waitFor(page, /30\.\d\d Hz/);
  const active = await page.locator('.string.on small').allInnerTexts();
  if (!/30\.8[789] Hz/.test(t) || active[0] !== '5') fail('bass B0: ' + t + ' string ' + active); else ok('5-string bass: B0 read as ' + /(30\.\d\d) Hz/.exec(t)[1] + ' Hz on string 5');
  if (shots) await page.screenshot({ path: path.join(shots, '4-bass5-b0.png') });
  await browser.close();
}

/* 5. Traditional instrument picker */
{
  const { browser, page } = await open('a2-110.wav');
  await page.getByRole('button', { name: /Chromatic/ }).click();
  await page.getByPlaceholder('Search').fill('braguesa');
  await page.getByRole('button', { name: /Viola braguesa · Moda nova/ }).click();
  const mode = await page.locator('.mode').innerText();
  if (!/braguesa/i.test(mode)) fail('picker did not switch: ' + mode); else ok('instrument picker: ' + mode);
  if (shots) { await page.getByRole('button', { name: /braguesa/i }).click(); await page.getByPlaceholder('Search').fill(''); await page.screenshot({ path: path.join(shots, '5-picker.png') }); }
  await browser.close();
}

/* 7. Green hold: a note wavering ±6 cents stays green instead of flickering */
{
  const { browser, page } = await open('a2-wobble.wav', stringMode('gtr-std'));
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await waitFor(page, /Hz .*cents/);
  const t0 = Date.now(); while (Date.now() - t0 < 8000 && (await page.evaluate(() => document.documentElement.dataset.tint)) !== 'in') await sleep(50);
  const seen = [];
  for (let i = 0; i < 60; i++) { seen.push(await page.evaluate(() => document.documentElement.dataset.tint)); await sleep(50); }
  const flips = seen.filter((x, i) => i && x !== seen[i - 1]).length;
  const green = seen.filter((x) => x === 'in').length / seen.length;
  if (green < 0.95 || flips > 1) fail(`green flickers on a ±6 cent wobble: ${Math.round(green * 100)}% green, ${flips} flips`); else ok(`±6 cent wobble holds green: ${Math.round(green * 100)}% of 3 s, ${flips} flips`);
  await browser.close();
}

/* 8. Strobe: still when in tune, moving when sharp */
for (const [file, still] of [['a2-110.wav', true], ['b2-126.wav', false]]) {
  const { browser, page } = await open(file, `localStorage.setItem('moshly-hz:settings:v1', JSON.stringify({ view: 'strobe' }))`);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await waitFor(page, /Hz .*cents/);
  await sleep(500);
  // Read the slowest band row twice and find how far it slid (cross-correlation of the pixel row).
  const row = () => page.evaluate(() => {
    const c = document.querySelector('canvas.strobe'); const g = c.getContext('2d');
    const y = Math.round(c.height * 0.36 + (c.height * 0.54) / 6); const d = g.getImageData(0, y, c.width, 1).data;
    const out = []; for (let i = 0; i < c.width; i++) out.push(d[i * 4 + 3] * (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2])); return out;
  });
  const shift = (a, b) => { let best = 0, bs = -Infinity; const n = a.length, lo = Math.round(n * 0.2), hi = Math.round(n * 0.8); for (let s = -120; s <= 120; s++) { let v = 0; for (let i = lo; i < hi; i++) v += a[i] * (b[i + s] ?? 0); if (v > bs) { bs = v; best = s; } } return best; };
  const a = await row(); await sleep(250); const b = await row();
  const px = Math.abs(shift(a, b)); const moved = px > 4;
  if (moved === still) fail(`strobe ${file}: bands slid ${px} px in 250 ms`); else ok(`strobe ${file}: ${moved ? `bands moving (${px} px in 250 ms, sharp)` : `bands still (${px} px in 250 ms, in tune)`}`);
  if (shots) await page.screenshot({ path: path.join(shots, `7-strobe-${still ? 'in' : 'sharp'}.png`) });
  await browser.close();
}

/* 6. Line input on a 2-channel interface: the guitar is on input 2 only */
{
  const { browser, page } = await open('e2e-input2.wav'.replace('e2e', 'e2'));
  await page.getByRole('button', { name: 'Start tuning' }).click();
  const t = await waitFor(page, /82\.\d\d Hz/);
  const chip = (await page.locator('.chip-in').innerText()).replace(/\s+/g, ' ');
  if (!/82\.4[01] Hz/.test(t)) fail('input 2 not followed in Auto: ' + t + ' | ' + chip); else ok('interface input 2 followed automatically: ' + /(82\.\d\d) Hz/.exec(t)[1] + ' Hz, chip "' + chip + '"');
  if (/Auto/.test(chip)) {
    await page.locator('.chip-in').click();
    const names = await page.locator('.in-item b').allInnerTexts();
    ok('input picker lists: ' + names.join(' | '));
    await page.getByRole('radio', { name: 'Input 1', exact: true }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await sleep(2500);
    const after = (await page.locator('.hz').innerText()).trim();
    if (/82\./.test(after)) fail('forcing input 1 still reads input 2: ' + after); else ok('forcing input 1 (silent) stops the reading: "' + after.replace(/\s+/g, ' ') + '"');
  } else console.log('     note: this Chromium delivered the fake input as mono, channel picker not shown');
  if (shots) await page.screenshot({ path: path.join(shots, '6-interface-input2.png') });
  const foot = await page.locator('footer').innerText();
  if (!/MCore \d+\.\d+\.\d+/.test(foot)) fail('engine version missing in footer'); else ok('footer shows ' + /MCore [\d.]+/.exec(foot)[0]);
  await browser.close();
}

/* 10. A saved interface that is gone: the channel forced on it must not silence the input used instead (the tone is on input 2) */
{
  const { browser, page } = await open('e2-input2.wav', `localStorage.setItem('moshly-hz:settings:v1', JSON.stringify({ inputId: 'gone', inputLabel: 'Old interface', channel: 0 }))`);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  const t = await waitFor(page, /82\.\d\d Hz/);
  if (!/82\.4[01] Hz/.test(t) || !/Old interface is not available/.test(t)) fail('fallback input is silent: ' + t); else ok('saved interface gone: the default input is read');
  await browser.close();
}

/* 11. The page is hidden while the microphone is still opening: it must not stay open behind the user's back */
{
  const { browser, page } = await open('a2-110.wav', `(() => {
    const md = navigator.mediaDevices, real = md.getUserMedia.bind(md); let state = 'visible';
    md.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, 1000)); return (window.micStream = await real(c)); };
    Object.defineProperty(document, 'visibilityState', { get: () => state });
    window.setVisible = (v) => { state = v; document.dispatchEvent(new Event('visibilitychange')); };
  })()`);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await page.evaluate(() => window.setVisible('hidden'));
  await sleep(2500);
  const mic = await page.evaluate(() => window.micStream?.getTracks()[0].readyState);
  if (mic !== 'ended') fail('microphone left open on a hidden page: ' + mic); else ok('hidden while starting: the microphone is released');
  await page.evaluate(() => window.setVisible('visible'));
  await page.getByRole('button', { name: 'Start tuning' }).click();
  const t = await waitFor(page, /110\.\d Hz/);
  if (!/110\.0 Hz/.test(t)) fail('tuner does not start again: ' + t); else ok('and the tuner starts again');
  await browser.close();
}

/* 9. The look follows Moshly's cookies, and changes when the user comes back with another choice */
{
  const { browser, page, errors } = await open('a2-110.wav');
  const look = () => page.evaluate(() => { const d = document.documentElement; return `${d.dataset.skin} ${d.dataset.mode} ${getComputedStyle(d).backgroundColor}`; });
  const expect = async (want, what) => { const got = await look(); if (got !== want) fail(`look, ${what}: ${got}, expected ${want}`); else ok(`look, ${what}: ${got}`); };
  await expect('neo dark rgb(24, 24, 24)', 'nothing chosen');
  for (const [skin, mode, bg] of [['neo', 'light', 'rgb(255, 243, 221)'], ['legacy', 'light', 'rgb(245, 246, 250)'], ['legacy', 'dark', 'rgb(14, 15, 20)'], ['neo', 'dark', 'rgb(24, 24, 24)']]) {
    await page.evaluate(([s, m]) => { document.cookie = `moshly_skin=${s}.${Date.now()}; path=/`; document.cookie = `moshly_theme=${m}.${Date.now()}; path=/`; dispatchEvent(new Event('focus')); }, [skin, mode]);
    await expect(`${skin} ${mode} ${bg}`, 'chosen in Moshly');
    if (shots) await page.screenshot({ path: path.join(shots, `8-look-${skin}-${mode}.png`) });
  }
  if (errors.length) fail('console errors: ' + errors.join(' | '));
  await browser.close();
}

server.kill();
console.log(process.exitCode ? 'E2E FAILED' : 'E2E PASSED');
