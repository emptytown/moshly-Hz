import { afterEach, describe, expect, it, vi } from 'vitest';
import { GROUPS, TUNINGS } from '../../src/tuner/tunings';

/** The modules as Hz loads them with that choice in Moshly's cookie. */
async function open(lang: 'en' | 'pt' | 'es') {
  vi.resetModules();
  vi.stubGlobal('document', { cookie: `moshly_lang=${lang}.1` });
  return { ...(await import('../../src/lib/lang')), ...(await import('../../src/tuner/tuningText')) };
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const texts = [...GROUPS.map((g) => g.label), ...TUNINGS.flatMap((x) => [x.name, x.hint ?? ''])];

const english = /\b(Guitar|Bass|Standard|step|down|High|pentatonic|Arabic|Violin|Cello|on all|strings|pitch|traditional|Eastern|Other|re-entrant)\b/;

describe('language', () => {
  it('is English until someone chooses, and leaves the tunings as they are', async () => {
    const { t, tuningText } = await open('en');
    expect(t('String {n}', { n: 2 })).toBe('String 2');
    for (const text of texts) expect(tuningText(text)).toBe(text);
  });
  it('shows the tunings in Portuguese, with no English word left', async () => {
    const { tuningText } = await open('pt');
    expect(tuningText('Guitar 6 · Half step down')).toBe('Guitarra 6 · Meio-tom abaixo');
    expect(tuningText('Viola braguesa · em Ré')).toBe('Viola braguesa · em Ré');
    expect(texts.map(tuningText).filter((text) => english.test(text))).toEqual([]);
  });
  it('shows the tunings in Spanish, with no English word left', async () => {
    const { tuningText } = await open('es');
    expect(tuningText('Guitar 6 · Half step down')).toBe('Guitarra 6 · Medio tono abajo');
    expect(texts.map(tuningText).filter((text) => english.test(text))).toEqual([]);
  });
});
