import type { NeedleState } from './Strip';

/**
 * Cents arc from −50 to +50 around the target note. The colour runs red → yellow → green → yellow → red,
 * the in-tune band glows, and the marker glides (CSS transition on a rotation) instead of jumping.
 */
export function Gauge({ cents, state, tolerance }: { cents: number | null; state: NeedleState; tolerance: number }) {
  const R = 150, cx = 170, cy = 172, SPAN = 52;
  const pt = (deg: number, r = R) => { const a = ((deg - 90) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const arc = (a0: number, a1: number, r = R) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`; };
  const deg = (c: number) => (Math.max(-50, Math.min(50, c)) / 50) * SPAN;
  const tol = deg(tolerance);
  const has = cents != null;
  const ticks: number[] = [];
  for (let c = -50; c <= 50; c += 5) ticks.push(c);
  return (
    <svg class={`gauge ${state}`} viewBox="0 0 340 74" aria-hidden="true">
      <defs>
        <linearGradient id="g-grad" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stop-color="var(--color-error)" />
          <stop offset=".3" stop-color="var(--color-warning)" />
          <stop offset=".5" stop-color="var(--color-success)" />
          <stop offset=".7" stop-color="var(--color-warning)" />
          <stop offset="1" stop-color="var(--color-error)" />
        </linearGradient>
      </defs>
      <path d={arc(-SPAN, SPAN)} class="g-track" />
      <path d={arc(-SPAN, SPAN)} class="g-color" stroke="url(#g-grad)" />
      <path d={arc(-tol, tol)} class="g-zone" />
      {ticks.map((c) => { const big = c % 25 === 0; const [x0, y0] = pt(deg(c), R - (big ? 9 : 5)), [x1, y1] = pt(deg(c), R - 14); return <line x1={x0} y1={y0} x2={x1} y2={y1} class={c === 0 ? 'g-tick zero' : big ? 'g-tick big' : 'g-tick'} />; })}
      <text x={pt(-SPAN - 6)[0]} y={pt(-SPAN - 6)[1] + 4} class="g-lab" text-anchor="end">♭</text>
      <text x={pt(SPAN + 6)[0]} y={pt(SPAN + 6)[1] + 4} class="g-lab">♯</text>
      <g class={`g-marker${has ? '' : ' hidden'}`} style={{ transform: `rotate(${has ? deg(cents) : 0}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
        <line x1={cx} y1={cy - R + 16} x2={cx} y2={cy - R - 2} class="g-hand" />
        <circle cx={cx} cy={cy - R} r="7.5" class="g-dot" />
      </g>
    </svg>
  );
}
