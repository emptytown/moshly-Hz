// Writes the synthetic WAV files used by scripts/e2e.mjs as the fake microphone. Usage: node scripts/make-fixtures.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] ?? 'fixtures');
fs.mkdirSync(dir, { recursive: true });
const SR = 48000;

/** channels: 1 = mono; 2 = stereo with the tone only on input 2 (an instrument on the second input of an interface). */
function wav(name, hz, seconds = 4, channels = 1, wobble = 0) {
  const n = SR * seconds;
  const pcm = Buffer.alloc(n * 2 * channels);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    // vibrato: ±wobble cents at 4 Hz, phase-continuous (a real string drifting around the note)
    ph += (2 * Math.PI * hz * 2 ** ((wobble * Math.sin((2 * Math.PI * 4 * i) / SR)) / 1200)) / SR;
    let x = 0;
    for (let k = 1; k <= 8; k++) x += ((k === 1 ? 0.5 : 1) / k) * Math.sin(ph * k + k);
    const v = Math.round(Math.max(-1, Math.min(1, x * 0.18)) * 32767);
    if (channels === 1) pcm.writeInt16LE(v, i * 2);
    else { pcm.writeInt16LE(0, i * 4); pcm.writeInt16LE(v, i * 4 + 2); }
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2 * channels, 28);
  h.writeUInt16LE(2 * channels, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(path.join(dir, name), Buffer.concat([h, pcm]));
}

wav('a2-110.wav', 110);        // A2 in tune
wav('a2-close.wav', 110.6);    // A2 +9.4 cents
wav('b2-126.wav', 126);        // B2 +35 cents (the reference screenshot)
wav('b0-30.87.wav', 30.87);    // lowest string of a 5-string bass
wav('a2-wobble.wav', 110, 4, 1, 6); // A2 wavering ±6 cents: green must hold, not flicker
wav('e2-input2.wav', 82.41, 4, 2); // stereo interface, guitar low E on input 2 only
console.log('fixtures written to', dir);
