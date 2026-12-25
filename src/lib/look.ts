/**
 * Hz follows the look chosen in Moshly (launcher / Account): Neo Brut or Legacy Purple, day or night.
 * Moshly writes it to the moshly_skin / moshly_theme cookies on .moshly.io. Hz has no picker and never writes them.
 * The look goes on <html> (data-skin, data-mode); styles/moshly.css and styles/skins.css do the rest.
 */
import { createMoshlyShell } from './moshlyShell';
import { onReturn, sharedFamily, sharedMode } from './moshlySkins';

export const shell = createMoshlyShell({ app: 'hz' });
/** Fired on window after the look changes, for what CSS cannot reach (the canvases, theme-color). */
export const LOOK_EVENT = 'moshly:look';

export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function applyLook() {
  const html = document.documentElement;
  // Nothing chosen yet: Neo Brut at night, as in the other tools.
  const skin = sharedFamily()?.value ?? 'neo', mode = sharedMode()?.value ?? 'dark';
  if (html.dataset.skin === skin && html.dataset.mode === mode) return;
  html.dataset.skin = skin;
  html.dataset.mode = mode;
  html.classList.toggle('framed', shell.inShell);
  // The frame's bar, and the page showing around the tool, take Hz's paper so everything reads as one surface.
  shell.setTheme({ ...shell.themeFromCss(document.body), border: cssVar('--nb-line'), accent: cssVar('--nb-lime') });
  dispatchEvent(new Event(LOOK_EVENT));
}

/** Call once, before anything is drawn. Checked again when the user comes back to the page. */
export function followLook() { applyLook(); onReturn(applyLook); }
