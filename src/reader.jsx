import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, CaseSensitive, ChevronDown, FileText, ListOrdered, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Part } from './part.jsx';
import CommandButton from './parts/pk3-kokonut-command-button/components/kokonutui/command-button';
import { Digits, Segmented } from './readout.jsx';
import DwellStrip from './dwell.jsx';
import { fitChars } from './engine.js';

const pad2 = n => String(n).padStart(2, '0');
const WINDOW = 36; // lines drawn either side of the focus; the rest are masked out anyway
const TOP = 28;    // the page's top margin inside the sheet

// The two views of the same passage: as a course prints it, and as FoveaMask sets it for your distance.
export const VIEWS = [
  { value: 'original', label: 'Original', title: 'The passage as a course page prints it (O)' },
  { value: 'mask', label: 'FoveaMask', title: 'One spaced line at a time (O)' }
];
const SPEECH = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
const RATES = [0.8, 1, 1.2];
const startView = () => new URLSearchParams(location.search).get('view') === 'original' ? 'original' : 'mask';

export const TYPEFACES = [
  { value: 'sans', label: 'Sans', title: 'Geist, a sans serif', family: 'var(--sans)' },
  { value: 'serif', label: 'Serif', title: 'Newsreader, a serif made for screens', family: 'var(--serif-read)', className: 'seg-serif' },
  { value: 'mono', label: 'Mono', title: 'JetBrains Mono, every letter the same width', family: 'var(--mono)', className: 'seg-mono' }
];

// The reading sheet: the whole passage on a page that moves under a fixed reading window. The line in focus sits
// in the amber band at the same height on screen every time; its neighbours fade with distance.
export default function ReadingSheet({ text, pageLabel, readings, readingId, pickReading, lines, result, typeface, setTypeface, title, source, move, restart, canRestart, session, distance, onFit }) {
  const [view, setView] = useState(startView);
  const original = view === 'original';
  // Read aloud: the browser's own voice reads the line in focus, whole, and stops when the line changes.
  const [listening, setListening] = useState(false);
  const [rate, setRate] = useState(1);
  const [keepGoing, setKeepGoing] = useState(true);
  const said = useRef(0);
  const moveRef = useRef(move);
  moveRef.current = move;
  const viewport = useRef(null);
  const items = useRef(new Map());
  const [geo, setGeo] = useState({ offset: TOP, anchor: TOP, band: 40, ready: false });
  const active = result.active;
  const lineHeight = Math.max(result.rowPitch, result.fontSize * 1.35);
  const first = Math.max(0, active - WINDOW);
  const last = Math.min(lines.length, active + WINDOW + 1);
  const family = (TYPEFACES.find(t => t.value === typeface) || TYPEFACES[0]).family;

  const measure = useCallback(() => {
    const v = viewport.current, el = items.current.get(active);
    if (!v || !el) return;
    const band = el.offsetHeight;
    // The reading height: a little above the middle. The page rests at its top margin until the focus gets there,
    // then the page moves and the focus stays put.
    const reading = Math.max(TOP, Math.round(v.clientHeight * 0.36 - band / 2));
    const anchor = Math.min(reading, TOP + el.offsetTop);
    const offset = anchor - el.offsetTop;
    setGeo(g => g.offset === offset && g.anchor === anchor && g.band === band && g.ready ? g : { offset, anchor, band, ready: true });
  }, [active]);

  useLayoutEffect(measure, [measure, lines, result.fontSize, result.letterGap, lineHeight, typeface]);
  // How many characters fit across the text column at this type size and gap; the lines are broken to fit, so the
  // focus line never wraps onto a second row.
  // The estimate comes from the font's mean letter width; if a line of wide letters still wraps, the cap for this
  // width and spacing drops below that line and stays there until the width or spacing changes.
  const sheet = useRef(null);
  const tight = useRef({ key: '', max: Infinity });
  const fit = useCallback(() => {
    const ol = sheet.current, tx = ol?.querySelector('.tx');
    if (!ol || !tx || !onFit) return;
    const css = getComputedStyle(ol);
    const font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const key = `${tx.clientWidth}|${font}|${result.letterGap}`;
    if (tight.current.key !== key) tight.current = { key, max: Infinity };
    const wrapped = [...ol.querySelectorAll('.tx')].filter(el => el.offsetHeight > lineHeight * 1.5 && el.textContent.includes(' ')).map(el => el.textContent.length);
    if (wrapped.length) tight.current.max = Math.min(tight.current.max, Math.min(...wrapped) - 1);
    onFit(Math.min(fitChars(tx.clientWidth, font, result.letterGap), tight.current.max));
  }, [onFit, result.letterGap, lineHeight]);
  useLayoutEffect(fit, [fit, lines, result.fontSize, typeface]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { measure(); fit(); });
    if (viewport.current) ro.observe(viewport.current);
    document.fonts?.ready.then(() => { measure(); fit(); });
    return () => ro.disconnect();
  }, [measure, fit]);

  // The arrow keys drive the two line keys while the sheet is on screen and no other control wants them.
  const when = useCallback(event => {
    if (event.defaultPrevented) return false;
    const t = event.target;
    if (t instanceof Element && t.closest('[role="slider"],[role="tab"],[role="radio"],[role="radiogroup"],select,summary,details')) return false;
    const r = viewport.current?.getBoundingClientRect();
    return !!r && r.bottom > 60 && r.top < window.innerHeight - 60;
  }, []);

  // O flips between the printed page and the spaced view, as long as the reader is not typing.
  useEffect(() => {
    const onKey = event => {
      const key = event.key.toLowerCase();
      if (key !== 'o' && !(key === 'r' && SPEECH)) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const t = event.target;
      if (t instanceof Element && t.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (key === 'o') setView(v => v === 'original' ? 'mask' : 'original');
      else { setView('mask'); setListening(on => !on); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const n = lines.length;
  const spoken = !original && n > 0 ? lines[Math.min(active, n - 1)].text : '';
  useEffect(() => {
    if (!SPEECH) return undefined;
    const synth = window.speechSynthesis;
    const id = ++said.current;
    synth.cancel();
    if (!listening || !spoken) return undefined;
    // A short pause after cancel(): some browsers drop an utterance queued in the same tick.
    const start = setTimeout(() => {
      const u = new SpeechSynthesisUtterance(spoken);
      u.rate = rate;
      u.lang = document.documentElement.lang || 'en';
      u.onend = () => {
        if (said.current !== id) return;
        if (keepGoing && active < n - 1) moveRef.current(1);
        else if (keepGoing) setListening(false);
      };
      u.onerror = event => { if (said.current === id && event.error !== 'interrupted' && event.error !== 'canceled') setListening(false); };
      synth.speak(u);
    }, 60);
    return () => clearTimeout(start);
  }, [listening, spoken, rate, keepGoing, active, n]);
  useEffect(() => () => { if (SPEECH) { said.current++; window.speechSynthesis.cancel(); } }, []);
  useEffect(() => { if (!SPEECH) document.getElementById('key-listen')?.setAttribute('hidden', ''); }, []);
  const paragraphs = String(text ?? '').split(/\n\s*\n/u).map(p => p.trim()).filter(Boolean);
  const position = n ? `Line ${active + 1} of ${n}` : 'Paste or open a passage to read.';
  const atEnd = !n || active >= n - 1;
  const waiting = session.start === null && !atEnd;
  return <section className="sheet rise" style={{ '--read': family, '--d': '40ms' }} aria-label="Reading sheet">
    <header className="sheet-head">
      <div className="sheet-title">
        <span className="tile tile-sm"><FileText className="i" aria-hidden="true" /></span>
        <div className="sheet-name">
          <label className="pick">
            <span className="sr-only">Course reading</span>
            <select value={readingId} onChange={event => pickReading(event.target.value)}>
              {!readingId && <option value="">{title}</option>}
              {readings.map(r => <option key={r.id} value={r.id}>{r.course}: {r.title}</option>)}
            </select>
            <ChevronDown className="i" aria-hidden="true" />
          </label>
          {source && <span className="src">{source}</span>}
        </div>
      </div>
      <div className="sheet-tools">
        <div className="tool-group view-group">
          <Segmented label="View" value={view} options={VIEWS} onChange={setView} />
        </div>
        <div className="tool-group type-group">
          <CaseSensitive className="i tool-ico" aria-hidden="true" />
          <Segmented label="Reading typeface" value={typeface} options={TYPEFACES} onChange={setTypeface} />
        </div>
        <Part id="mix3-motion-sliding-number" className="line-count">
          <ListOrdered className="i tool-ico" aria-hidden="true" />
          <span className="lc-label">Line</span>
          <span className="big">{n ? <Digits value={active + 1} pad /> : '0'}</span>
          <span className="of" aria-hidden="true">/ {pad2(n)}</span>
          <span className="sr-only" aria-live="polite">{position}</span>
        </Part>
      </div>
    </header>

    <div ref={viewport} className="viewport" id="result" data-view={view} data-result data-scrolled={geo.offset < TOP ? '' : undefined} tabIndex={0} aria-label="Reading canvas. The up and down arrow keys move between lines.">
      {n > 0 && <span className="band" data-pulse={active % 2 ? 'a' : 'b'} aria-hidden="true" style={{ transform: `translateY(${geo.anchor}px)`, height: geo.band }} />}
      <ol ref={sheet} className="lines" style={{ transform: `translateY(${geo.offset}px)`, fontFamily: family, fontSize: result.fontSize, letterSpacing: result.letterGap, lineHeight: `${lineHeight}px`, opacity: geo.ready ? 1 : 0 }} start={first + 1}>
        {lines.slice(first, last).map((line, k) => {
          const i = first + k;
          const d = Math.min(3, Math.abs(i - active));
          return <li key={i} ref={el => { if (el) items.current.set(i, el); else items.current.delete(i); }} data-d={d} aria-current={i === active ? 'true' : undefined}>
            <span className="ln" aria-hidden="true">{pad2(i + 1)}</span>
            <span className="tx">{line.text}</span>
          </li>;
        })}
      </ol>
      {n > 0 && <Caliper top={geo.anchor} height={Math.min(geo.band, lineHeight)} pitch={lineHeight} raised={lineHeight > result.rowPitch + 0.05} />}
      {n > 0 && <div className="original-page" aria-hidden={!original} inert={!original ? '' : undefined}>
        <p className="op-run"><BookOpen className="i" aria-hidden="true" /><span>{pageLabel || 'Course reading'}</span><span className="op-folio">as printed</span></p>
        <h3 className="op-title">{title}</h3>
        <div className="op-cols">{paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>
        <p className="op-note">Two columns, small type, tight lines: every word crowded by its neighbours. Press <kbd>↓</kbd> or switch to FoveaMask.</p>
      </div>}
      {!n && <p className="empty-sheet"><FileText className="i" aria-hidden="true" />Paste a passage under Your text, or open a course PDF, and it appears here one line at a time.</p>}
    </div>

    <footer className="sheet-foot">
      <div className="controls">
        <Part id="pk3-kokonut-command-button" className="cmd-pair">
          <CommandButton className="cmd cmd-back" shortcut="arrowup" when={when} onClick={() => { if (original) setView('mask'); else move(-1); }} disabled={!n || active === 0} aria-label="Back one line">Back</CommandButton>
          <CommandButton id="next-line" className="cmd cmd-next" data-beacon={waiting || undefined} shortcut="arrowdown" when={when} onClick={() => { if (original) setView('mask'); else move(1); }} disabled={atEnd && !original} aria-label={original ? 'Show the spaced view' : 'Next line'}>{original ? 'Read it spaced' : 'Next line'}</CommandButton>
        </Part>
        <button type="button" className="btn btn-ghost btn-icon" onClick={restart} disabled={!canRestart} title="Start the passage again and reset the timing"><RotateCcw className="i" aria-hidden="true" /><span>Restart</span></button>
        {SPEECH && <div className="listen" role="group" aria-label="Read aloud">
          <button type="button" className="btn listen-btn" aria-pressed={listening} disabled={!n} onClick={() => { setView('mask'); setListening(on => !on); }} title="Read the line in focus aloud (R)">
            {listening ? <VolumeX className="i" aria-hidden="true" /> : <Volume2 className="i" aria-hidden="true" />}<span>{listening ? 'Stop' : 'Listen'}</span>
          </button>
          <button type="button" className="btn listen-rate" onClick={() => setRate(r => RATES[(RATES.indexOf(r) + 1) % RATES.length])} aria-label={`Speaking rate ${rate} times. Change it.`} title="Speaking rate"><span className="num">{rate}×</span></button>
          <label className="listen-auto" title="Move to the next line when the voice finishes"><input type="checkbox" checked={keepGoing} onChange={event => setKeepGoing(event.target.checked)} /><span>Keep going</span></label>
        </div>}
      </div>
      <DwellStrip lines={lines} session={session} />
    </footer>
  </section>;
}

// A caliper on the band's right edge: its jaws span one line pitch, the number is the pitch in CSS pixels.
function Caliper({ top, height, pitch, raised }) {
  const h = Math.max(12, height);
  return <div className="caliper" aria-hidden="true" style={{ transform: `translateY(${top}px)`, height: h }}>
    <svg viewBox={`0 0 12 ${h}`} preserveAspectRatio="none">
      <line x1="11" y1="0.75" x2="0" y2="0.75" />
      <line x1="11" y1={h - 0.75} x2="0" y2={h - 0.75} />
      <line className="spine" x1="11" y1="0" x2="11" y2={h} />
    </svg>
    <div className="cal-label"><b className="num">{pitch.toFixed(1)} px</b><span>{raised ? 'pitch, 1.35×' : 'line pitch'}</span></div>
  </div>;
}
