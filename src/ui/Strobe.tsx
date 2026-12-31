import { useEffect, useRef } from 'preact/hooks';
import { t } from '../lib/lang';
import { LOOK_EVENT, cssVar as css } from '../lib/look';
import { noteParts, type Notation } from '../tuner/notes';
import type { StripTarget } from './Strip';

/** Bands per row and their relative speed: like the octave rings of a mechanical strobe, each row runs twice as fast. */
const ROWS = [{ bars: 6, speed: 1 }, { bars: 12, speed: 2 }, { bars: 24, speed: 4 }];
/** Pixels per second per cent of error on the slowest row. 1 cent still drifts visibly; 50 cents is fast but readable. */
const PX_PER_CENT = 7;

/**
 * Strobe view. The bands stand still when the note is in tune and drift right when sharp, left when flat, at a speed
 * proportional to the error in cents. It reacts to very small errors, which makes it the precise mode for final tuning.
 */
export function Strobe({ live, notation }: { live: { current: StripTarget }; notation: Notation }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const notationRef = useRef(notation);
  notationRef.current = notation;

  useEffect(() => {
    const cv = canvas.current!;
    const g = cv.getContext('2d')!;
    let raf = 0, last = performance.now(), w = 0, h = 0, dpr = 1;
    const phase = ROWS.map(() => 0);
    const readColors = () => ({ text: css('--color-text-primary'), dim: css('--color-text-tertiary'), off: css('--color-error'), close: css('--color-warning'), in: css('--color-success'), idle: css('--color-border-strong'), font: css('--font-sans'), glow: Number(css('--glow')), well: css('--strobe-well') });
    let colors = readColors();
    const onLook = () => { colors = readColors(); };
    addEventListener(LOOK_EVENT, onLook);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const resize = () => { dpr = Math.min(3, devicePixelRatio || 1); const r = cv.getBoundingClientRect(); w = r.width; h = r.height; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); };
    const ro = new ResizeObserver(resize); ro.observe(cv); resize();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const at = live.current;
      const active = at.cents != null && at.midi != null && !at.held;
      const cents = active ? Math.max(-50, Math.min(50, at.cents!)) : 0;
      const col = at.state === 'in' ? colors.in : at.state === 'close' ? colors.close : at.state === 'off' ? colors.off : colors.idle;

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      // Note name on top.
      const top = h * 0.2;
      if (at.targetMidi != null) {
        const p = noteParts(at.targetMidi, notationRef.current);
        const size = Math.min(64, h * 0.2);
        g.fillStyle = colors.text; g.globalAlpha = at.held ? 0.5 : 1;
        g.font = `800 ${p.name.length > 1 ? size * 0.75 : size}px ${colors.font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const nw = g.measureText(p.name).width;
        g.fillText(p.name, w / 2, top);
        g.font = `600 ${Math.round(size * 0.36)}px ${colors.font}`; g.textAlign = 'left';
        if (p.accidental) g.fillText(p.accidental, w / 2 + nw / 2 + 3, top - size * 0.25);
        g.globalAlpha *= 0.7; g.fillText(String(p.octave), w / 2 + nw / 2 + 3, top + size * 0.2);
        g.globalAlpha = 1;
      } else {
        g.fillStyle = colors.dim; g.font = `600 15px ${colors.font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(t('Strobe'), w / 2, top);
      }

      // Bands inside a rounded window that fades at the sides.
      const x0 = 8, x1 = w - 8, y0 = h * 0.36, y1 = h * 0.9, rowH = (y1 - y0) / ROWS.length;
      g.save();
      roundRect(g, x0, y0, x1 - x0, y1 - y0, 14); g.clip();
      g.fillStyle = colors.well; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      ROWS.forEach((row, i) => {
        const period = (x1 - x0) / row.bars;
        if (active && !reduce) phase[i] = (phase[i] + cents * PX_PER_CENT * row.speed * dt) % period;
        const y = y0 + i * rowH + 3, hh = rowH - 6;
        g.fillStyle = col; g.globalAlpha = active ? 0.9 - i * 0.18 : 0.25;
        if (at.state === 'in' && active) { g.shadowColor = col; g.shadowBlur = 12 * colors.glow; }
        for (let x = x0 - period + (((phase[i] % period) + period) % period); x < x1; x += period) g.fillRect(x, y, period / 2, hh);
        g.shadowBlur = 0;
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'destination-in';
      const fade = g.createLinearGradient(x0, 0, x1, 0);
      fade.addColorStop(0, 'rgba(0,0,0,0.15)'); fade.addColorStop(0.18, 'rgba(0,0,0,1)'); fade.addColorStop(0.82, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0.15)');
      g.fillStyle = fade; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.globalCompositeOperation = 'source-over';
      g.restore();

      // Direction hints under the bands.
      g.fillStyle = colors.dim; g.font = `600 12px ${colors.font}`; g.textBaseline = 'top';
      g.textAlign = 'left'; g.fillText(`◀ ${t('flat')}`, x0 + 4, y1 + 8);
      g.textAlign = 'right'; g.fillText(`${t('sharp')} ▶`, x1 - 4, y1 + 8);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener(LOOK_EVENT, onLook); };
  }, []);

  return <canvas ref={canvas} class="strip strobe" role="img" aria-label={t('Strobe. Bands stand still when in tune, drift right when sharp and left when flat.')} />;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
