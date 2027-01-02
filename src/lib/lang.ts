import { langLocale, moshlyLang } from '@emptytown/moshly-lang';
import { ES } from './es';
import { PT } from './pt';

/**
 * The language of the interface, chosen in Moshly and read once, as Hz opens. Texts are written in English where they
 * are used, as t('String {n} locked', { n }), and their Portuguese and Spanish are in pt.ts and es.ts under the same English (`pnpm check:lang`).
 */
export const lang = moshlyLang();
export const locale = langLocale(lang);
const texts: Record<string, string> = { en: {}, pt: PT, es: ES }[lang];

export const t = (english: string, values: Record<string, string | number> = {}): string =>
  (texts[english] ?? english).replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
