// Writes the synthetic WAV files used by scripts/e2e.mjs as the fake microphone. Usage: node scripts/make-fixtures.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] ?? 'fixtures');
fs.mkdirSync(dir, { recursive: true });
const SR = 48000;

function wav(name, hz, seconds = 4) {
  const n = SR * seconds;
  const pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    let x = 0;
    for (let k = 1; k <= 8; k++) x += ((k === 1 ? 0.5 : 1) / k) * Math.sin((2 * Math.PI * hz * k * i) / SR + k);
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x * 0.18)) * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(path.join(dir, name), Buffer.concat([h, pcm]));
}

wav('a2-110.wav', 110);        // A2 in tune
wav('a2-close.wav', 110.6);    // A2 +9.4 cents
wav('b2-126.wav', 126);        // B2 +35 cents (the reference screenshot)
wav('b0-30.87.wav', 30.87);    // lowest string of a 5-string bass
console.log('fixtures written to', dir);
