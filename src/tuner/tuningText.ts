import { t } from '../lib/lang';

/** The groups, and the parts of the tunings' names and hints, that change with the language. Names of instruments of one country stay as they are. */
const TEXTS: Record<string, string> = {
  Guitar: t('Guitar'), Bass: t('Bass'), 'Portuguese traditional': t('Portuguese traditional'), 'Asian and Middle Eastern': t('Asian and Middle Eastern'), Other: t('Other'),
  'Guitar 6': t('Guitar 6'), 'Guitar 7': t('Guitar 7'), 'Bass 4': t('Bass 4'), 'Bass 5': t('Bass 5'), 'Bass 6': t('Bass 6'),
  Standard: t('Standard'), 'Half step down': t('Half step down'), 'Full step down': t('Full step down'), 'High C': t('High C'),
  'D pentatonic': t('D pentatonic'), Arabic: t('Arabic'), Violin: t('Violin'), Viola: t('Viola'), Cello: t('Cello'),
  '8 — base pitch follows the singer': t('8 — base pitch follows the singer'),
  'G C E A (re-entrant)': t('G C E A (re-entrant)'),
  'D E F♯ A B on all 21 strings': t('D E F♯ A B on all 21 strings'),
  'D G A B♭ E♭ on all 13 strings': t('D G A B♭ E♭ on all 13 strings'),
};

/** A group, or a tuning's name or hint ("Guitar 6 · Half step down") in the language of the interface. */
export const tuningText = (text: string) => text.split(' · ').map((part) => TEXTS[part] ?? part).join(' · ');
