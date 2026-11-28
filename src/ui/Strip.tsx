import { useEffect, useRef } from 'preact/hooks';
import { noteParts, type Notation } from '../tuner/notes';

export type NeedleState = 'idle' | 'off' | 'close' | 'in';
export interface StripTarget { midi: number | null; targetMidi: number | null; state: NeedleState; held: boolean }

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * The horizontal reading: a ruler of notes slides under a fixed centre needle. The played pitch is always at the needle,
 * so a note label left of the needle means you are sharp of it, right of it means flat.
 * Drawn on a canvas at display refresh rate; position follows the reading with a short critically damped glide.
 */
export function Strip({ live, notation }: { live: { current: StripTarget }; notation: Notation }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const notationRef = useRef(notation);
  notationRef.current = notation;

  useEffect(() => {
    const cv = canvas.current!;
    const g = cv.getContext('2d')!;
    let raf = 0, pos = 57, last = performance.now(), w = 0, h = 0, dpr = 1;
    const colors = { text: css('--color-text-primary'), dim: css('--color-text-tertiary'), tick: css('--color-text-secondary'), off: css('--color-error'), close: css('--color-warning'), in: css('--color-success'), idle: css('--color-border-strong') };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      dpr = Math.min(3, devicePixelRatio || 1);
      const r = cv.getBoundingClientRect();
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv); resize();

    const draw = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const t = live.current;
      if (t.midi != null) {
        if (Math.abs(t.midi - pos) > 7 || reduce) pos = t.midi;
        else pos += (t.midi - pos) * (1 - Math.exp(-dt / 0.06));
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const pps = Math.max(70, Math.min(150, w / 4.2)); // pixels per semitone
      const cx = w / 2;
      const labelY = h * 0.36, rulerY = h * 0.66;
      const active = t.midi != null;
      const nearest = t.targetMidi ?? Math.round(pos);
      const span = Math.ceil(cx / pps) + 1;
      const base = Math.round(pos);

      // Ticks every 10 cents; tall on each note, medium on the half-way point.
      g.lineCap = 'round';
      for (let c = (base - span) * 10; c <= (base + span) * 10; c++) {
        const x = cx + (c / 10 - pos) * pps;
        if (x < -2 || x > w + 2) continue;
        const k = ((c % 10) + 10) % 10;
        const len = k === 0 ? 34 : k === 5 ? 20 : 12;
        g.strokeStyle = colors.tick; g.globalAlpha = (active ? 1 : 0.5) * (k === 0 ? 0.95 : 0.55);
        g.lineWidth = k === 0 ? 2 : 1.25;
        g.beginPath(); g.moveTo(x, rulerY - len / 2); g.lineTo(x, rulerY + len / 2); g.stroke();
      }
      g.globalAlpha = 1;

      // Note labels, letter big and the accidental and octave small.
      const big = Math.round(Math.min(64, Math.max(40, pps * 0.6)));
      for (let n = base - span; n <= base + span; n++) {
        const x = cx + (n - pos) * pps;
        if (x < -pps || x > w + pps) continue;
        const p = noteParts(n, notationRef.current);
        const on = n === nearest && active;
        g.fillStyle = on ? colors.text : colors.dim;
        g.globalAlpha = on ? 1 : active ? 0.75 : 0.45;
        g.font = `700 ${p.name.length > 1 ? big * 0.7 : big}px ${css('--font-sans')}`;
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        const nameW = g.measureText(p.name).width;
        g.fillText(p.name, x, labelY + big * 0.35);
        g.font = `600 ${Math.round(big * 0.34)}px ${css('--font-sans')}`;
        g.textAlign = 'left';
        if (p.accidental) g.fillText(p.accidental, x + nameW / 2 + 2, labelY - big * 0.12);
        g.fillText(String(p.octave), x + nameW / 2 + 2, labelY + big * 0.35);
      }
      g.globalAlpha = 1;

      // Fixed needle with triangles top and bottom.
      const col = t.state === 'in' ? colors.in : t.state === 'idle' ? colors.idle : t.state === 'close' ? colors.close : colors.off;
      const top = h * 0.08, bot = h * 0.92;
      g.globalAlpha = t.held ? 0.55 : 1;
      if (t.state === 'in') { g.shadowColor = col; g.shadowBlur = 14; }
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx, top + 10); g.lineTo(cx, bot - 10); g.stroke();
      g.beginPath(); g.moveTo(cx - 10, top - 4); g.lineTo(cx + 10, top - 4); g.lineTo(cx, top + 14); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(cx - 10, bot + 4); g.lineTo(cx + 10, bot + 4); g.lineTo(cx, bot - 14); g.closePath(); g.fill();
      g.shadowBlur = 0; g.globalAlpha = 1;

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={canvas} class="strip" role="img" aria-label="Pitch ruler. The played pitch sits under the centre needle." />;
}
