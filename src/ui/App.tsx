import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MicError, startSession, type Session } from '../audio/session';
import type { RawFrame } from '../engine/pitch';
import { A4_MAX, A4_MIN, loadSettings, saveSettings, type Settings } from '../state/settings';
import { centsBetween, fmtCents, fmtHz, hzFromMidi, noteLabel, noteParts, octaveOf, type Notation } from '../tuner/notes';
import { CHROMATIC, GROUPS, TUNINGS, coursesWithNote, nearestString, tuningById, type Tuning } from '../tuner/tunings';
import { Tracker, qualityWord, type Reading } from '../tuner/tracker';
import { Gauge } from './Gauge';
import { Strip, type NeedleState, type StripTarget } from './Strip';

const SOURCE_URL = 'https://github.com/emptytown/moshly-Hz';
const UI_HZ = 12; // text readouts refresh at most this often so the digits stay readable

interface View { reading: Reading; targetMidi: number; cents: number; course: number | null; sameNote: number[] }

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [sheet, setSheet] = useState<'mode' | 'settings' | null>(null);
  const [locked, setLocked] = useState<number | null>(null);
  const session = useRef<Session | null>(null);
  const tracker = useRef(new Tracker(settings.a4));
  const live = useRef<StripTarget>({ midi: null, targetMidi: null, state: 'idle', held: false });
  const lastUi = useRef(0);
  const shown = useRef(false);
  const wake = useRef<any>(null);

  const tuning: Tuning | null = settings.tuningId === CHROMATIC ? null : tuningById(settings.tuningId) ?? null;
  const set = (p: Partial<Settings>) => setSettings((s) => { const n = { ...s, ...p }; saveSettings(n); return n; });

  useEffect(() => { tracker.current.a4 = settings.a4; tracker.current.reset(); }, [settings.a4]);
  useEffect(() => setLocked(null), [settings.tuningId]);

  // Everything the frame handler needs, read through a ref so the handler itself never changes.
  const ctx = useRef({ settings, tuning, locked });
  ctx.current = { settings, tuning, locked };

  const view = (r: Reading | null): View | null => {
    if (!r) return null;
    const { settings: s, tuning: tn, locked: lk } = ctx.current;
    if (!tn) { const target = Math.round(r.midi); return { reading: r, targetMidi: target, cents: centsBetween(r.hz, hzFromMidi(target, s.a4)), course: null, sameNote: [] }; }
    const t = nearestString(r.hz, tn, s.a4, lk);
    return { reading: r, targetMidi: t.midi, cents: t.cents, course: t.course.number, sameNote: coursesWithNote(tn, t.midi) };
  };
  const stateOf = (v: View | null, tol: number): NeedleState => (!v ? 'idle' : Math.abs(v.cents) <= tol ? 'in' : Math.abs(v.cents) <= 15 ? 'close' : 'off');

  function onFrame(f: RawFrame) {
    const r = tracker.current.push(f, performance.now());
    const v = view(r);
    live.current = { midi: r?.midi ?? null, targetMidi: v?.targetMidi ?? null, state: stateOf(v, ctx.current.settings.tolerance), held: !!r?.held };
    const now = performance.now();
    if (now - lastUi.current > 1000 / UI_HZ || !!r !== shown.current) { lastUi.current = now; shown.current = !!r; setReading(r); }
  }

  async function start() {
    setError(null); setStarting(true);
    try {
      session.current = await startSession(onFrame, (e) => { setError(e.message); stop(); });
      setRunning(true);
    } catch (e) {
      setError(e instanceof MicError || e instanceof Error ? e.message : String(e));
    } finally { setStarting(false); }
  }
  function stop() {
    session.current?.stop(); session.current = null;
    tracker.current.reset(); live.current = { midi: null, targetMidi: null, state: 'idle', held: false };
    setRunning(false); setReading(null); shown.current = false;
  }

  // Keep the screen on while tuning, if the browser allows it.
  useEffect(() => {
    const nav = navigator as any;
    if (!running || !settings.keepAwake || !nav.wakeLock) return;
    let cancelled = false;
    const take = () => nav.wakeLock.request('screen').then((l: any) => { if (cancelled) l.release(); else wake.current = l; }).catch(() => {});
    take();
    const onVis = () => { if (document.visibilityState === 'visible') take(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVis); wake.current?.release?.(); wake.current = null; };
  }, [running, settings.keepAwake]);

  // Stop the microphone when the tab is hidden: saves battery and the mic indicator goes off.
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'hidden' && session.current) stop(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); session.current?.stop(); };
  }, []);

  const v = view(reading);
  const state = stateOf(v, settings.tolerance);
  const modeName = tuning ? tuning.name : 'Chromatic';
  const dir = !v ? '' : state === 'in' ? 'In tune' : v.cents < 0 ? 'Tune up' : 'Tune down';

  const tint = tuning && v && !v.reading.held ? state : 'idle';
  useEffect(() => {
    document.documentElement.dataset.tint = tint;
    const colors: Record<string, string> = { idle: '#0E0F14', off: '#3B1217', close: '#3A2F0C', in: '#0F3A22' };
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', colors[tint] ?? colors.idle);
  }, [tint]);

  return (
    <div class={`app${tuning ? ` tint tint-${tint}` : ''}`}>
      <header class="top">
        <button class="mode" onClick={() => setSheet('mode')} aria-haspopup="dialog">
          <span class="clip">{modeName}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div class="brand" aria-label="Hz, a Moshly app"><span class="mark">Hz</span></div>
        <button class="icon" onClick={() => setSheet('settings')} aria-label="Settings">
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M10.3 2.5h3.4l.5 2.6a7.5 7.5 0 0 1 1.9 1.1l2.5-.9 1.7 2.9-2 1.8a7.6 7.6 0 0 1 0 2.2l2 1.8-1.7 2.9-2.5-.9a7.5 7.5 0 0 1-1.9 1.1l-.5 2.6h-3.4l-.5-2.6a7.5 7.5 0 0 1-1.9-1.1l-2.5.9-1.7-2.9 2-1.8a7.6 7.6 0 0 1 0-2.2l-2-1.8 1.7-2.9 2.5.9a7.5 7.5 0 0 1 1.9-1.1z" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
        </button>
      </header>

      <main>
        <section class="stage" aria-live="off">
          <Strip live={live} notation={settings.notation} />
          {!running && (
            <div class="start">
              <button class="btn primary big" onClick={start} disabled={starting}>{starting ? 'Starting…' : 'Start tuning'}</button>
              <p class="muted">Uses your microphone. Sound is analysed on this device and never uploaded or recorded.</p>
            </div>
          )}
        </section>

        {tuning && (
          <div class="strings" role="group" aria-label="Strings. Tap one to lock it, tap again for automatic.">
            {tuning.courses.map((c) => {
              const active = v ? (tuning.octaveFree ? v.sameNote.includes(c.number) : v.course === c.number) : false;
              return (
                <button
                  class={`string${active ? ' on' : ''}${locked === c.number ? ' locked' : ''}${active && state === 'in' ? ' ok' : ''}`}
                  aria-pressed={locked === c.number}
                  onClick={() => setLocked((l) => (l === c.number ? null : c.number))}
                >
                  <small>{c.number}</small>
                  <b>{noteLabel(c.notes[0], settings.notation, !tuning.octaveFree)}</b>
                </button>
              );
            })}
          </div>
        )}
        {tuning && <p class="hint">{locked ? `String ${locked} locked · tap it again for automatic` : tuning.octaveFree ? 'Automatic · matched by note in any octave (courses in octaves tune either string)' : 'Automatic string detection · tap a string to lock it'}</p>}

        <section class={`readout ${state}`} aria-live="polite">
          <Gauge cents={v ? v.cents : null} state={state} tolerance={settings.tolerance} />
          <div class="hz mono">{v ? <>{fmtHz(v.reading.hz)}<span> Hz</span></> : <span class="dim">— Hz</span>}</div>
          <div class="cents mono">{v ? `${fmtCents(v.cents)} cents · ${dir}` : running ? 'Play a single note' : ' '}</div>
          <dl class="stats">
            <div><dt>Note</dt><dd>{v ? <NoteName midi={v.targetMidi} notation={settings.notation} /> : '—'}</dd></div>
            <div><dt>Octave</dt><dd class="mono">{v ? octaveOf(v.reading.midi) : '—'}</dd></div>
            <div><dt>Target</dt><dd class="mono">{v ? `${fmtHz(hzFromMidi(v.targetMidi, settings.a4))} Hz` : '—'}</dd></div>
            <div><dt>Signal</dt><dd class="mono">{v ? <>{v.reading.quality}% <small>{qualityWord(v.reading.quality)}</small></> : '—'}</dd></div>
          </dl>
          {v?.reading.clipped && <p class="note warn-text">Input is clipping: move the instrument a little further from the mic.</p>}
          {error && <p class="error" role="alert">{error}</p>}
          {running && <button class="btn sm" onClick={stop}>Stop</button>}
        </section>
      </main>

      <footer>
        Hz · free in the <a href="https://moshly.io">Moshly</a> set · powered by the Tonic engine · A4 = {settings.a4} Hz · <a href={SOURCE_URL}>Source (AGPL)</a>
      </footer>

      {sheet === 'mode' && <ModeSheet current={settings.tuningId} notation={settings.notation} onPick={(id) => { set({ tuningId: id }); setSheet(null); }} onClose={() => setSheet(null)} />}
      {sheet === 'settings' && <SettingsSheet s={settings} set={set} onClose={() => setSheet(null)} />}
    </div>
  );
}

function NoteName({ midi, notation }: { midi: number; notation: Notation }) {
  const p = noteParts(midi, notation);
  return <span class="nn">{p.name}<sup>{p.accidental}</sup><sub>{p.octave}</sub></span>;
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('button, input')?.focus();
    return () => removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div class="row between"><h2>{title}</h2><button class="btn sm" onClick={onClose}>Done</button></div>
        {children}
      </div>
    </div>
  );
}

function ModeSheet({ current, notation, onPick, onClose }: { current: string; notation: Notation; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => TUNINGS.filter((t) => !q || `${t.name} ${t.hint ?? ''}`.toLowerCase().includes(q.toLowerCase())), [q]);
  const Item = ({ id, name, hint }: { id: string; name: string; hint?: string }) => (
    <button class={`item${current === id ? ' on' : ''}`} onClick={() => onPick(id)} aria-current={current === id}>
      <b>{name}</b>{hint && <small>{hint}</small>}
    </button>
  );
  return (
    <Sheet title="Instrument" onClose={onClose}>
      <input class="search" type="search" placeholder="Search instruments and tunings" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      <div class="list">
        {!q && <Item id={CHROMATIC} name="Chromatic" hint="Any note, any instrument" />}
        {GROUPS.map((g) => {
          const items = list.filter((t) => t.group === g.id);
          if (!items.length) return null;
          return (
            <section key={g.id}>
              <h3>{g.label}</h3>
              {items.map((t) => <Item id={t.id} name={t.name} hint={t.hint ?? t.courses.map((c) => noteLabel(c.notes[0], notation, false)).join(' ')} />)}
            </section>
          );
        })}
        {!list.length && <p class="muted">Nothing matches. Chromatic mode tunes any instrument.</p>}
      </div>
    </Sheet>
  );
}

function SettingsSheet({ s, set, onClose }: { s: Settings; set: (p: Partial<Settings>) => void; onClose: () => void }) {
  const Seg = <T,>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => <button role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div class="field">
        <span>Reference pitch A4</span>
        <div class="stepper">
          <button class="btn sm" onClick={() => set({ a4: Math.max(A4_MIN, s.a4 - 1) })} aria-label="Lower reference">−</button>
          <b class="mono">{s.a4} Hz</b>
          <button class="btn sm" onClick={() => set({ a4: Math.min(A4_MAX, s.a4 + 1) })} aria-label="Raise reference">+</button>
          {s.a4 !== 440 && <button class="btn sm" onClick={() => set({ a4: 440 })}>Reset</button>}
        </div>
      </div>
      <div class="field"><span>Note names</span><Seg label="Note names" value={s.notation} onChange={(notation) => set({ notation })} options={[['sharp', 'C♯ D'], ['flat', 'D♭ D'], ['solfege', 'Dó Ré Mi']] as [Notation, string][]} /></div>
      <div class="field"><span>In tune within</span><Seg label="In tune within" value={s.tolerance} onChange={(tolerance) => set({ tolerance })} options={[[2, '±2 ¢'], [3, '±3 ¢'], [5, '±5 ¢']]} /></div>
      <label class="field toggle"><span>Keep screen on while tuning</span><input type="checkbox" checked={s.keepAwake} onChange={(e) => set({ keepAwake: (e.target as HTMLInputElement).checked })} /></label>
      <p class="muted">Signal % is how far the reading can be trusted: steadiness of the pitch, how clean the harmonics are and whether the input is strong enough. It is not a volume meter.</p>
    </Sheet>
  );
}
