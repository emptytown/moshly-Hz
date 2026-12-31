import { useEffect, useRef } from 'preact/hooks';
import { t } from '../lib/lang';
import { LOOK_EVENT, cssVar as css } from '../lib/look';
import { noteParts, type Notation } from '../tuner/notes';

export type NeedleState = 'idle' | 'off' | 'close' | 'in';
export interface StripTarget { midi: number | null; targetMidi: number | null; state: NeedleState; held: boolean; cents?: number | null }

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
    const readColors = () => ({ text: css('--color-text-primary'), dim: css('--color-text-tertiary'), tick: css('--color-text-secondary'), off: css('--color-error'), close: css('--color-warning'), in: css('--color-success'), idle: css('--color-border-strong'), font: css('--font-sans'), glow: Number(css('--glow')) });
    let colors = readColors();
    const onLook = () => { colors = readColors(); };
    addEventListener(LOOK_EVENT, onLook);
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

      const col = t.state === 'in' ? colors.in : t.state === 'idle' ? colors.idle : t.state === 'close' ? colors.close : colors.off;
      const lens = (x: number) => Math.max(0, 1 - Math.abs(x - cx) / (w / 2)); // 1 at the needle, 0 at the edges

      // Distance band: from the target note to the needle, in the state colour, so "how far" reads at a glance.
      if (active && t.targetMidi != null) {
        const tx = cx + (t.targetMidi - pos) * pps;
        const x0 = Math.min(tx, cx), x1 = Math.max(tx, cx);
        if (x1 - x0 > 1) {
          g.fillStyle = col; g.globalAlpha = t.held ? 0.12 : 0.22;
          roundRect(g, x0, rulerY - 5, x1 - x0, 10, 5); g.fill();
        }
        g.globalAlpha = 1;
      }

      // Ticks every 10 cents; tall on each note, medium on the half-way point. Taller and brighter near the needle.
      g.lineCap = 'round';
      for (let c = (base - span) * 10; c <= (base + span) * 10; c++) {
        const x = cx + (c / 10 - pos) * pps;
        if (x < -2 || x > w + 2) continue;
        const k = ((c % 10) + 10) % 10;
        const l = lens(x);
        const len = (k === 0 ? 30 : k === 5 ? 18 : 10) * (0.7 + 0.5 * l);
        g.strokeStyle = colors.tick; g.globalAlpha = (active ? 1 : 0.55) * (k === 0 ? 0.9 : 0.45) * (0.25 + 0.75 * l);
        g.lineWidth = k === 0 ? 2 : 1.25;
        g.beginPath(); g.moveTo(x, rulerY - len / 2); g.lineTo(x, rulerY + len / 2); g.stroke();
      }
      g.globalAlpha = 1;

      // Note labels with a lens: biggest and brightest at the needle, smaller towards the edges.
      const big = Math.round(Math.min(68, Math.max(42, pps * 0.62)));
      for (let n = base - span; n <= base + span; n++) {
        const x = cx + (n - pos) * pps;
        if (x < -pps || x > w + pps) continue;
        const p = noteParts(n, notationRef.current);
        const on = n === nearest && active;
        const l = lens(x);
        const size = big * (0.62 + 0.38 * l) * (p.name.length > 1 ? 0.72 : 1);
        g.fillStyle = on ? colors.text : colors.dim;
        g.globalAlpha = on ? 1 : (active ? 0.85 : 0.55) * (0.2 + 0.8 * l);
        if (on && t.state === 'in' && !t.held) { g.shadowColor = colors.in; g.shadowBlur = 22 * colors.glow; }
        g.font = `${on ? 800 : 700} ${size}px ${colors.font}`;
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        const nameW = g.measureText(p.name).width;
        const baseY = labelY + size * 0.35;
        g.fillText(p.name, x, baseY);
        g.shadowBlur = 0;
        g.font = `600 ${Math.round(size * 0.34)}px ${colors.font}`;
        g.textAlign = 'left';
        if (p.accidental) g.fillText(p.accidental, x + nameW / 2 + 2, baseY - size * 0.5);
        g.globalAlpha *= 0.7;
        g.fillText(String(p.octave), x + nameW / 2 + 2, baseY);
      }
      g.globalAlpha = 1;

      // Soft fade at both edges.
      g.globalCompositeOperation = 'destination-in';
      const fade = g.createLinearGradient(0, 0, w, 0);
      fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.16, 'rgba(0,0,0,1)'); fade.addColorStop(0.84, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fade; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';

      // Fixed needle with rounded triangles top and bottom, glowing in the state colour.
      const top = h * 0.08, bot = h * 0.92;
      g.globalAlpha = t.held ? 0.5 : 1;
      g.shadowColor = col; g.shadowBlur = colors.glow * (t.state === 'idle' ? 0 : t.state === 'in' ? 20 : 10);
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.5; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(cx, top + 12); g.lineTo(cx, bot - 12); g.stroke();
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(cx - 9, top - 3); g.lineTo(cx + 9, top - 3); g.lineTo(cx, top + 12); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(cx - 9, bot + 3); g.lineTo(cx + 9, bot + 3); g.lineTo(cx, bot - 12); g.closePath(); g.fill(); g.stroke();
      g.shadowBlur = 0; g.globalAlpha = 1;

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener(LOOK_EVENT, onLook); };
  }, []);

  return <canvas ref={canvas} class="strip" role="img" aria-label={t('Pitch ruler. The played pitch sits under the centre needle.')} />;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y); g.arcTo(x + w, y, x + w, y + h, rr); g.arcTo(x + w, y + h, x, y + h, rr); g.arcTo(x, y + h, x, y, rr); g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}
