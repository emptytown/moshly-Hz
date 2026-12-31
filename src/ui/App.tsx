import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MicError, listInputs, startSession, type ChannelMode, type InputDevice, type Session } from '../audio/session';
import pkg from '../../package.json';
import type { TunerFrame as RawFrame } from '@emptytown/mcore/tuner';
import { A4_MAX, A4_MIN, loadSettings, saveSettings, type Settings } from '../state/settings';
import { centsBetween, fmtCents, fmtHz, hzFromMidi, noteLabel, noteParts, octaveOf, type Notation } from '../tuner/notes';
import { CHROMATIC, GROUPS, TUNINGS, coursesWithNote, nearestString, tuningById, type Tuning } from '../tuner/tunings';
import { SMOOTHING_DEFAULT, Tracker, qualityWord, type Reading } from '../tuner/tracker';
import { GreenLatch } from '../tuner/latch';
import { t } from '../lib/lang';
import { LOOK_EVENT, cssVar, shell } from '../lib/look';
import { tuningText } from '../tuner/tuningText';
import { Gauge } from './Gauge';
import { Strip, type NeedleState, type StripTarget } from './Strip';
import { Strobe } from './Strobe';

/** package.json pins MCore to a file: vendor/emptytown-mcore-<version>.tgz */
const MCORE_VERSION = /(\d+\.\d+\.\d+)\.tgz$/.exec(pkg.dependencies['@emptytown/mcore'])?.[1] ?? '';
const smoothingWord = (v: number) => (v === 0 ? t('Raw') : v < 40 ? t('Light') : v <= 60 ? t('Default') : v < 100 ? t('Calm') : t('Smoothest'));

/** Text readouts refresh at most this often so the digits stay readable: 20 a second when raw, 12 at the default, 4 when smoothest. */
const uiHz = (smoothing: number) => Math.round(20 - 16 * smoothing / 100);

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
  const tracker = useRef(new Tracker(settings.a4, settings.smoothing));
  const live = useRef<StripTarget>({ midi: null, targetMidi: null, state: 'idle', held: false });
  const lastUi = useRef(0);
  const shown = useRef(false);
  const latch = useRef(new GreenLatch());
  const latched = useRef<NeedleState>('idle');
  const wake = useRef<any>(null);
  const [inputs, setInputs] = useState<InputDevice[]>([]);
  const [channels, setChannels] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [inputLabel, setInputLabel] = useState<string | null>(settings.inputLabel);

  const tuning: Tuning | null = settings.tuningId === CHROMATIC ? null : tuningById(settings.tuningId) ?? null;
  const set = (p: Partial<Settings>) => setSettings((s) => { const n = { ...s, ...p }; saveSettings(n); return n; });

  useEffect(() => { tracker.current.a4 = settings.a4; tracker.current.reset(); }, [settings.a4]);
  useEffect(() => { tracker.current.smoothing = settings.smoothing; }, [settings.smoothing]);
  useEffect(() => setLocked(null), [settings.tuningId]);

  // Everything the frame handler needs, read through a ref so the handler itself never changes.
  const ctx = useRef({ settings, tuning, locked });
  ctx.current = { settings, tuning, locked };

  const view = (r: Reading | null): View | null => {
    if (!r) return null;
    const { settings: s, tuning: tn, locked: lk } = ctx.current;
    if (!tn) { const target = Math.round(r.midi); return { reading: r, targetMidi: target, cents: centsBetween(r.hz, hzFromMidi(target, s.a4)), course: null, sameNote: [] }; }
    const near = nearestString(r.hz, tn, s.a4, lk);
    return { reading: r, targetMidi: near.midi, cents: near.cents, course: near.course.number, sameNote: coursesWithNote(tn, near.midi) };
  };
  const stateOf = (v: View | null, tol: number): NeedleState => (!v ? 'idle' : Math.abs(v.cents) <= tol ? 'in' : Math.abs(v.cents) <= 15 ? 'close' : 'off');

  function onFrame(f: RawFrame) {
    const now = performance.now();
    const r = tracker.current.push(f, now);
    const v = view(r);
    // Strict to enter green, forgiving to leave it (see tuner/latch.ts). While a note is held after it died, keep the last colour.
    if (!v) { latch.current.reset(); latched.current = 'idle'; }
    else if (!v.reading.held) {
      const green = latch.current.update(v.cents, v.targetMidi, ctx.current.settings.tolerance, now);
      const base = stateOf(v, ctx.current.settings.tolerance);
      latched.current = green ? 'in' : base === 'in' ? 'close' : base;
    }
    live.current = { midi: r?.midi ?? null, targetMidi: v?.targetMidi ?? null, state: latched.current, held: !!r?.held, cents: v?.cents ?? null };
    if (now - lastUi.current > 1000 / uiHz(ctx.current.settings.smoothing) || !!r !== shown.current) { lastUi.current = now; shown.current = !!r; setReading(r); }
  }

  async function start(over: Partial<Settings> = {}) {
    const s = { ...settings, ...over };
    setError(null); setNotice(null); setStarting(true);
    try {
      const sess = await startSession(onFrame, (e) => { setError(e.message); stop(); void refreshInputs(); }, { deviceId: s.inputId, channel: s.channel, onChannels: setChannels });
      // Left while the microphone was opening (permission prompt, slow phone): the hidden handler had nothing to stop yet.
      if (document.visibilityState === 'hidden') { sess.stop(); return; }
      session.current = sess;
      setInputLabel(sess.label);
      if (sess.fellBack) setNotice(t('{input} is not available, using {other}.', { input: s.inputLabel ?? t('The chosen input'), other: sess.label }));
      else if (s.inputId && sess.label !== s.inputLabel) set({ inputLabel: sess.label });
      setRunning(true);
      void refreshInputs();
    } catch (e) {
      setError(e instanceof MicError || e instanceof Error ? e.message : String(e));
    } finally { setStarting(false); }
  }
  async function refreshInputs() { try { setInputs(await listInputs()); } catch { /* not supported */ } }
  /** Switching input restarts the session on the new device; the channel switches live. */
  function chooseInput(id: string | null) {
    const label = inputs.find((d) => d.deviceId === id)?.label ?? null;
    set({ inputId: id, inputLabel: label, channel: 'auto' });
    setChannels(1);
    if (session.current) { stop(); void start({ inputId: id, inputLabel: label, channel: 'auto' }); }
  }
  function chooseChannel(c: ChannelMode) { set({ channel: c }); session.current?.setChannel(c); }
  useEffect(() => {
    void refreshInputs();
    const md = navigator.mediaDevices;
    const onChange = () => void refreshInputs();
    md?.addEventListener?.('devicechange', onChange);
    return () => md?.removeEventListener?.('devicechange', onChange);
  }, []);

  function stop() {
    session.current?.stop(); session.current = null;
    tracker.current.reset(); latch.current.reset(); latched.current = 'idle'; live.current = { midi: null, targetMidi: null, state: 'idle', held: false };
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
  const free = t('Hz · free in the {moshly} set').split('{moshly}'); // around the link
  const state: NeedleState = v ? latched.current : 'idle';
  const modeName = tuning ? tuningText(tuning.name) : t('Chromatic');
  const dir = !v ? '' : state === 'in' ? t('In tune') : v.cents < 0 ? t('Tune up') : t('Tune down');

  const tint = tuning && v && !v.reading.held ? state : 'idle';
  const aura = v && !v.reading.held ? state : 'idle';
  useEffect(() => {
    document.documentElement.dataset.tint = tint;
    const paint = () => document.querySelector('meta[name=theme-color]')?.setAttribute('content', cssVar(tint === 'idle' ? '--color-bg-primary' : `--${tint}-3`));
    paint();
    addEventListener(LOOK_EVENT, paint);
    return () => removeEventListener(LOOK_EVENT, paint);
  }, [tint]);

  // A string counts as tuned once it has sat in the green for half a second. A short tick on phones that can vibrate.
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => setDone([]), [settings.tuningId]);
  const inKey = state === 'in' && v && tuning ? (tuning.octaveFree ? v.sameNote : [v.course!]).join(',') : '';
  useEffect(() => {
    if (!inKey) return;
    const id = setTimeout(() => {
      setDone((d) => { const add = inKey.split(',').map(Number).filter((n) => !d.includes(n)); if (add.length) try { navigator.vibrate?.(12); } catch { /* not allowed */ } return add.length ? [...d, ...add] : d; });
    }, 500);
    return () => clearTimeout(id);
  }, [inKey]);

  return (
    <div class={`app${tuning ? ` tint tint-${tint}` : ''}`}>
      <div class={`aura aura-${aura}${tuning ? ' strong' : ''}`} aria-hidden="true"><i class="a-idle" /><i class="a-off" /><i class="a-close" /><i class="a-in" /></div>
      <header class="top">
        <button class="mode" onClick={() => setSheet('mode')} aria-haspopup="dialog">
          <svg class="mode-ic" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">{tuning
            ? <path d="M7 3v18M11 3v18M15 3v18M19 3v18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            : <path d="M3 12h2l2-6 3 12 3-15 3 15 2-6h3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />}</svg>
          <span class="clip">{modeName}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        {/* Inside Moshly the bar above already shows the tool's icon and name. */}
        {!shell.inShell && <div class="brand" aria-label={t('Hz, a Moshly app')}><span class="mark">Hz</span></div>}
        <button class="icon" onClick={() => setSheet('settings')} aria-label={t('Settings')}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M10.3 2.5h3.4l.5 2.6a7.5 7.5 0 0 1 1.9 1.1l2.5-.9 1.7 2.9-2 1.8a7.6 7.6 0 0 1 0 2.2l2 1.8-1.7 2.9-2.5-.9a7.5 7.5 0 0 1-1.9 1.1l-.5 2.6h-3.4l-.5-2.6a7.5 7.5 0 0 1-1.9-1.1l-2.5.9-1.7-2.9 2-1.8a7.6 7.6 0 0 1 0-2.2l-2-1.8 1.7-2.9 2.5.9a7.5 7.5 0 0 1 1.9-1.1z" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
        </button>
      </header>

      <main>
        <section class="stage" aria-live="off">
          {settings.view === 'strobe' ? <Strobe live={live} notation={settings.notation} /> : <Strip live={live} notation={settings.notation} />}
          <div class="viewsw" role="radiogroup" aria-label={t('Display')}>
            <button role="radio" aria-checked={settings.view === 'ruler'} class={settings.view === 'ruler' ? 'on' : ''} onClick={() => set({ view: 'ruler' })} aria-label={t('Ruler')} title={t('Ruler')}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M4 15v3M8 14v4M16 14v4M20 15v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
            </button>
            <button role="radio" aria-checked={settings.view === 'strobe'} class={settings.view === 'strobe' ? 'on' : ''} onClick={() => set({ view: 'strobe' })} aria-label={t('Strobe')} title={t('Strobe')}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h3M9 6h3M15 6h3M3 12h2M7 12h2M11 12h2M15 12h2M19 12h2M3 18h1.5M6 18h1.5M9 18h1.5M12 18h1.5M15 18h1.5M18 18h1.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
            </button>
          </div>
          {!running && (
            <div class="start">
              <div class="pulse" aria-hidden="true"><i /><i /><i /></div>
              <button class="btn primary big" onClick={() => start()} disabled={starting}>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
                {starting ? t('Starting…') : t('Start tuning')}
              </button>
              <p class="muted">{t('Uses your microphone. Sound is analysed on this device and never uploaded or recorded.')}</p>
            </div>
          )}
        </section>

        {tuning && (
          <div class="strings" role="group" aria-label={t('Strings. Tap one to lock it, tap again for automatic.')}>
            {tuning.courses.map((c) => {
              const active = v ? (tuning.octaveFree ? v.sameNote.includes(c.number) : v.course === c.number) : false;
              const p = noteParts(c.notes[0], settings.notation);
              return (
                <button
                  class={`string${active ? ` on ${state}` : ''}${locked === c.number ? ' locked' : ''}${done.includes(c.number) ? ' done' : ''}`}
                  aria-pressed={locked === c.number}
                  aria-label={`${t('String {n}', { n: c.number })}, ${noteLabel(c.notes[0], settings.notation, !tuning.octaveFree)}${done.includes(c.number) ? `, ${t('tuned')}` : ''}`}
                  onClick={() => setLocked((l) => (l === c.number ? null : c.number))}
                >
                  <span class="peg"><b>{p.name}<sup>{p.accidental}</sup>{!tuning.octaveFree && <sub>{p.octave}</sub>}</b></span>
                  <small>{c.number}</small>
                </button>
              );
            })}
          </div>
        )}
        {tuning && <p class="hint">{locked ? t('String {n} locked · tap it again for automatic', { n: locked }) : tuning.octaveFree ? t('Automatic · matched by note in any octave') : t('Automatic string detection · tap a string to lock it')}</p>}

        <section class={`readout ${state}${v?.reading.held ? ' held' : ''}`} aria-live="polite">
          <Gauge cents={v ? v.cents : null} state={state} tolerance={settings.tolerance} />
          <div class="hz mono">{v ? <>{fmtHz(v.reading.hz)}<span class="unit">Hz</span></> : <span class="dim">—<span class="unit">Hz</span></span>}</div>
          <div class="cents mono">{v ? <><b>{fmtCents(v.cents)}</b> cents<i>{dir}</i></> : <span class="idle">{running ? t('Play a single note') : ' '}</span>}</div>
          <dl class="stats">
            <div><dt>{t('Note')}</dt><dd>{v ? <NoteName midi={v.targetMidi} notation={settings.notation} /> : '—'}</dd></div>
            <div><dt>{t('Octave')}</dt><dd class="mono">{v ? octaveOf(v.reading.midi) : '—'}</dd></div>
            <div><dt>{t('Target')}</dt><dd class="mono">{v ? <>{fmtHz(hzFromMidi(v.targetMidi, settings.a4))}<small class="u"> Hz</small></> : '—'}</dd></div>
            <div><dt>{t('Signal')}</dt><dd class="mono">{v ? <>{v.reading.quality}%<Bars q={v.reading.quality} /><small>{qualityWord(v.reading.quality)}</small></> : '—'}</dd></div>
          </dl>
          {v?.reading.clipped && <p class="note warn-text">{t('Input is clipping: move the instrument a little further from the mic.')}</p>}
          {error && <p class="error" role="alert">{error}</p>}
          {notice && <p class="note warn-text">{notice}</p>}
          <div class="row controls">
            <button class="chip-in" onClick={() => setSheet('settings')} aria-label={t('Input: {name}. Change input', { name: inputLabel ?? t('default') })}>
              <InputIcon kind={inputs.find((d) => d.deviceId === settings.inputId)?.kind ?? (settings.inputId ? 'line' : 'mic')} />
              <span class="clip">{shortLabel(inputLabel ?? settings.inputLabel ?? t('Default microphone'))}</span>
              {channels > 1 && <small>{settings.channel === 'auto' ? t('Auto') : t('In {n}', { n: settings.channel + 1 })}</small>}
            </button>
            {running && <button class="btn ghost sm" onClick={stop}>{t('Stop')}</button>}
          </div>
        </section>
      </main>

      <footer>
        {free[0]}<a href="https://moshly.io" target={shell.hubLinkTarget}>Moshly</a>{free[1]} · A4 = {settings.a4} Hz<br />MCore {MCORE_VERSION}, {t('Moshly\'s proprietary engine')} · © 2026 Moshly
      </footer>

      {sheet === 'mode' && <ModeSheet current={settings.tuningId} notation={settings.notation} onPick={(id) => { set({ tuningId: id }); setSheet(null); }} onClose={() => setSheet(null)} />}
      {sheet === 'settings' && <SettingsSheet s={settings} set={set} onClose={() => setSheet(null)} inputs={inputs} channels={channels} running={running} onInput={chooseInput} onChannel={chooseChannel} />}
    </div>
  );
}

/** Five little bars for the signal %. A trust meter, not a volume meter. */
function Bars({ q }: { q: number }) {
  const lit = Math.round(q / 20);
  return <span class={`bars q${q >= 75 ? 'hi' : q >= 45 ? 'mid' : 'lo'}`} aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i class={i <= lit ? 'l' : ''} style={{ height: `${4 + i * 2}px` }} />)}</span>;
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
        <div class="row between"><h2>{title}</h2><button class="btn sm" onClick={onClose}>{t('Done')}</button></div>
        {children}
      </div>
    </div>
  );
}

function ModeSheet({ current, notation, onPick, onClose }: { current: string; notation: Notation; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => TUNINGS.filter((x) => !q || `${tuningText(x.name)} ${x.name} ${x.hint ?? ''}`.toLowerCase().includes(q.toLowerCase())), [q]);
  const Item = ({ id, name, hint }: { id: string; name: string; hint?: string }) => (
    <button class={`item${current === id ? ' on' : ''}`} onClick={() => onPick(id)} aria-current={current === id}>
      <b>{name}</b>{hint && <small>{hint}</small>}
    </button>
  );
  return (
    <Sheet title={t('Instrument')} onClose={onClose}>
      <input class="search" type="search" placeholder={t('Search instruments and tunings')} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      <div class="list">
        {!q && <Item id={CHROMATIC} name={t('Chromatic')} hint={t('Any note, any instrument')} />}
        {GROUPS.map((g) => {
          const items = list.filter((x) => x.group === g.id);
          if (!items.length) return null;
          return (
            <section key={g.id}>
              <h3>{tuningText(g.label)}</h3>
              {items.map((x) => <Item id={x.id} name={tuningText(x.name)} hint={x.hint ? tuningText(x.hint) : x.courses.map((c) => noteLabel(c.notes[0], notation, false)).join(' ')} />)}
            </section>
          );
        })}
        {!list.length && <p class="muted">{t('Nothing matches. Chromatic mode tunes any instrument.')}</p>}
      </div>
    </Sheet>
  );
}

function shortLabel(l: string): string { return l.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/^Default - /, ''); }

function InputIcon({ kind }: { kind: 'line' | 'mic' }) {
  return kind === 'line'
    ? <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h6m0-4v8h3a4 4 0 0 0 0-8zm7 4h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
    : <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>;
}

function SettingsSheet({ s, set, onClose, inputs, channels, running, onInput, onChannel }: {
  s: Settings; set: (p: Partial<Settings>) => void; onClose: () => void;
  inputs: InputDevice[]; channels: number; running: boolean; onInput: (id: string | null) => void; onChannel: (c: ChannelMode) => void;
}) {
  const named = inputs.some((d) => !/^(Input|Entrada) \d+$/.test(d.label));
  const Seg = <T,>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => <button role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
  return (
    <Sheet title={t('Settings')} onClose={onClose}>
      <div class="field">
        <span>{t('Input')}</span>
        <div class="inputs" role="radiogroup" aria-label={t('Input')}>
          <button role="radio" aria-checked={s.inputId === null} class={`in-item${s.inputId === null ? ' on' : ''}`} onClick={() => onInput(null)}>
            <InputIcon kind="mic" /><span><b>{t('System default')}</b><small>{t('Built-in or headset microphone')}</small></span>
          </button>
          {inputs.filter((d) => d.deviceId !== 'default').map((d) => (
            <button role="radio" aria-checked={s.inputId === d.deviceId} class={`in-item${s.inputId === d.deviceId ? ' on' : ''}`} onClick={() => onInput(d.deviceId)}>
              <InputIcon kind={d.kind} /><span><b class="clip">{shortLabel(d.label)}</b><small>{d.kind === 'line' ? t('Line / instrument input') : t('Microphone')}</small></span>
            </button>
          ))}
        </div>
        {!named && <p class="muted">{t('Device names appear after you allow the microphone once (tap Start tuning).')}</p>}
        <p class="muted">{t('Line in: plug the instrument into an audio interface (or a USB / Lightning adapter) and pick it here. Hi-Z or instrument inputs suit guitar and bass.')}</p>
      </div>
      {(channels > 1 || s.channel !== 'auto') && (
        <div class="field"><span>{t('Interface channel')}</span><Seg label={t('Interface channel')} value={s.channel} onChange={onChannel} options={[['auto', t('Auto')], [0, t('Input {n}', { n: 1 })], [1, t('Input {n}', { n: 2 })]] as [ChannelMode, string][]} /></div>
      )}
      {running && s.inputId !== null && <p class="muted">{t('Changing the input restarts the tuner on the new device.')}</p>}
      <div class="field">
        <span>{t('Reference pitch A4')}</span>
        <div class="stepper">
          <button class="btn sm" onClick={() => set({ a4: Math.max(A4_MIN, s.a4 - 1) })} aria-label={t('Lower reference')}>−</button>
          <b class="mono">{s.a4} Hz</b>
          <button class="btn sm" onClick={() => set({ a4: Math.min(A4_MAX, s.a4 + 1) })} aria-label={t('Raise reference')}>+</button>
          {s.a4 !== 440 && <button class="btn sm" onClick={() => set({ a4: 440 })}>{t('Reset')}</button>}
        </div>
      </div>
      <div class="field"><span>{t('Note names')}</span><Seg label={t('Note names')} value={s.notation} onChange={(notation) => set({ notation })} options={[['sharp', 'C♯ D'], ['flat', 'D♭ D'], ['solfege', 'Dó Ré Mi']] as [Notation, string][]} /></div>
      <div class="field"><span>{t('Display')}</span><Seg label={t('Display')} value={s.view} onChange={(view) => set({ view })} options={[['ruler', t('Ruler')], ['strobe', t('Strobe')]] as ['ruler' | 'strobe', string][]} /></div>
      <div class="field">
        <span>{t('Smoothing')}</span>
        <div class="slider">
          <small>{t('Raw')}</small>
          <input type="range" min={0} max={100} step={10} value={s.smoothing} aria-label={t('Smoothing')} aria-valuetext={smoothingWord(s.smoothing)} onInput={(e) => set({ smoothing: Number((e.target as HTMLInputElement).value) })} />
          <small>{t('Smooth')}</small>
          {s.smoothing !== SMOOTHING_DEFAULT && <button class="btn sm" onClick={() => set({ smoothing: SMOOTHING_DEFAULT })}>{t('Reset')}</button>}
        </div>
      </div>
      <div class="field"><span>{t('In tune within')}</span><Seg label={t('In tune within')} value={s.tolerance} onChange={(tolerance) => set({ tolerance })} options={[[2, '±2 ¢'], [3, '±3 ¢'], [5, '±5 ¢']]} /></div>
      <label class="field toggle"><span>{t('Keep screen on while tuning')}</span><input type="checkbox" checked={s.keepAwake} onChange={(e) => set({ keepAwake: (e.target as HTMLInputElement).checked })} /></label>
      <p class="muted">{t('Green turns on inside this window and holds while the note stays audibly in tune, so small wobbles of a real string do not flicker. Strobe shows even 1 cent as a slow drift.')}</p>
      <p class="muted">{t('Smoothing: to the left the reading follows every tiny change of the string (quicker, jumpier); to the right it glides and settles (calmer, a little slower). The middle is the default.')}</p>
      <p class="muted">{t('Signal % is how far the reading can be trusted: steadiness of the pitch, how clean the harmonics are and whether the input is strong enough. It is not a volume meter.')}</p>
    </Sheet>
  );
}
