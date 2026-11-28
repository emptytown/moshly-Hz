import type { NeedleState } from './Strip';

/** Cents arc from −50 to +50 around the target note. The green band is the in-tune tolerance. */
export function Gauge({ cents, state, tolerance }: { cents: number | null; state: NeedleState; tolerance: number }) {
  const R = 150, cx = 170, cy = 170, SPAN = 50; // degrees each side
  const pt = (deg: number, r = R) => { const a = ((deg - 90) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const arc = (a0: number, a1: number, r = R) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`; };
  const deg = (c: number) => (Math.max(-50, Math.min(50, c)) / 50) * SPAN;
  const tol = deg(tolerance);
  const has = cents != null;
  const d = has ? deg(cents) : 0;
  const [dx, dy] = pt(d);
  return (
    <svg class={`gauge ${state}`} viewBox="0 0 340 70" aria-hidden="true">
      <path d={arc(-SPAN, SPAN)} class="g-track" />
      <path d={arc(-tol, tol)} class="g-zone" />
      {[-50, -25, 0, 25, 50].map((c) => { const [x0, y0] = pt(deg(c), R - 7), [x1, y1] = pt(deg(c), R + 7); return <line x1={x0} y1={y0} x2={x1} y2={y1} class={c === 0 ? 'g-tick zero' : 'g-tick'} />; })}
      {has && Math.abs(d) > 0.5 && <path d={d > 0 ? arc(0, d) : arc(d, 0)} class="g-fill" />}
      {has && <circle cx={dx} cy={dy} r="7" class="g-dot" />}
    </svg>
  );
}
