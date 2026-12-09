import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { compute, phraseLines } from './engine.js';
import { Part } from './part.jsx';
import ReadingSheet, { TYPEFACES } from './reader.jsx';
import { AngleDiagram, DistanceCard, PACE_CAP, ReadingCard, SpacingCard } from './instruments.jsx';
import FaceControls from './face-controls.jsx';
import Anatomy from './anatomy.jsx';
import { CompareSection, TextSection } from './passage.jsx';
import ReadingLog from './reading-log.jsx';
import FirstRun from './tour.jsx';
import RecoveryCopy from './recovery-copy.jsx';
import { OPEN_PDF } from './pdf-import.jsx';
import { StatusIsland } from './parts/status-island/status-island';
import { SlackRail } from './parts/awm-ns-tabs-slack-cable/registry/core/tabs-slack-cable/component';
import READINGS from './readings.json';
import './startup.css';

// One reading measurement. It starts at the first forward move; dwell is the time spent on each line, back the
// number of times the reader moved up from it.
const fresh = (active = 0, n = 0) => ({ active, start: null, elapsed: 0, from: active, furthest: active, regressions: 0, arrived: null, dwell: Array(n).fill(0), back: Array(n).fill(0) });
const escape = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const EXPORT_FONT = { sans: 'Verdana, Arial, sans-serif', serif: 'Georgia, serif', mono: '"Courier New", monospace' };
// Where the dial starts: a laptop or desktop screen at 55 cm, a phone held in the hand at 35 cm.
const START_CM = window.matchMedia('(max-width: 640px)').matches ? 35 : 55;
const SECTIONS = ['read', 'method', 'text', 'compare', 'sessions', 'credits'];
// The course reading the page opens on: ?reading=biology|history|physics|crowding, Intro Biology otherwise.
const byId = id => READINGS.find(r => r.id === id);
const FIRST = byId(new URLSearchParams(location.search).get('reading')) || READINGS[0];
const readingFor = value => READINGS.find(r => r.text === value);

function renderLogTabs({ items, value, onValueChange }) {
  return <Part id="awm-ns-tabs-slack-cable"><SlackRail className="log-rail" aria-label="Reading log tools" items={items} value={value} onValueChange={onValueChange} /></Part>;
}

// The sidebar follows the section on screen: the link gets aria-current and the highlight slides to it.
function useSectionNav() {
  useEffect(() => {
    const nav = document.querySelector('.side-nav');
    if (!nav) return undefined;
    const links = new Map([...nav.querySelectorAll('a[data-nav]')].map(a => [a.dataset.nav, a]));
    const tabs = [...document.querySelectorAll('.tabbar a')];
    let current = null;
    const select = id => {
      if (!id || id === current || !links.has(id)) return;
      current = id;
      links.forEach((a, key) => { if (key === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      tabs.forEach(a => { if (a.getAttribute('href') === `#${id}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      const a = links.get(id);
      nav.style.setProperty('--ind-y', `${a.offsetTop}px`);
      nav.style.setProperty('--ind-h', `${a.offsetHeight}px`);
      nav.dataset.ready = '';
    };
    select('read');
    const seen = new Map();
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => seen.set(e.target.id, e.isIntersecting ? e.intersectionRect.height : 0));
      let best = null, most = 0;
      SECTIONS.forEach(id => { const h = seen.get(id) || 0; if (h > most) { most = h; best = id; } });
      select(best);
    }, { threshold: [0, 0.15, 0.3, 0.5, 0.75, 1], rootMargin: '-72px 0px -30% 0px' });
    const watch = () => SECTIONS.forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
    watch();
    const late = setTimeout(watch, 600); // sections drawn by React after the first pass
    const onResize = () => { const a = current && links.get(current); if (a) nav.style.setProperty('--ind-y', `${a.offsetTop}px`); };
    window.addEventListener('resize', onResize);
    return () => { io.disconnect(); clearTimeout(late); window.removeEventListener('resize', onResize); };
  }, []);
}

// Panels below the first screen rise in as they scroll into view. They are visible by default: only the ones below
// the fold at load are marked, an observer brings each in, and anything still waiting after six seconds is shown.
function useReveal() {
  useEffect(() => {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let io = null, safety = 0;
    const start = setTimeout(() => {
      const targets = [...document.querySelectorAll('.section-head, .section .card, .section .const')];
      const pending = targets.filter(el => el.getBoundingClientRect().top > window.innerHeight);
      pending.forEach(el => el.classList.add('reveal'));
      io = new IntersectionObserver(entries => entries.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      }), { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
      pending.forEach(el => io.observe(el));
      safety = setTimeout(() => pending.forEach(el => el.classList.add('in')), 6000);
    }, 120);
    return () => { clearTimeout(start); clearTimeout(safety); io?.disconnect(); };
  }, []);
}

function App() {
  const [text, setText] = useState(FIRST.text);
  const [origin, setOrigin] = useState({ kind: 'reading', id: FIRST.id });
  const [lastReading, setLastReading] = useState(FIRST.id);
  const [manualDistance, setDistance] = useState(START_CM);
  const [estimate, setEstimate] = useState(null);
  const [cameraKey, resetCamera] = useState(0);
  const [camera, setCamera] = useState({ phase: 'off', face: false, calibrated: false });
  const [logDistance, setLogDistance] = useState(null);
  const [typeface, setTypeface] = useState('sans');
  const [tasks, setTasks] = useState({});
  const [saved, setSaved] = useState(0);
  const distance = estimate ?? manualDistance;
  const [fit, setFit] = useState(Infinity);
  const lines = useMemo(() => phraseLines(text, fit), [text, fit]);
  const [session, setSession] = useState(() => fresh(0, phraseLines(FIRST.text).length));
  // When the lines are re-broken to fit a new width or spacing, keep the reader on the words they were reading.
  const shown = useRef({ text, lines });
  useEffect(() => {
    const was = shown.current;
    shown.current = { text, lines };
    if (was.text !== text || was.lines === lines) return;
    setSession(s => {
      const word = was.lines.slice(0, s.active).reduce((a, l) => a + l.words, 0);
      let i = 0, seen = 0;
      while (i < lines.length - 1 && seen + lines[i].words <= word) seen += lines[i++].words;
      return fresh(i, lines.length);
    });
    setLogDistance(null);
  }, [text, lines]);
  const result = compute({ text, active: session.active, distance, lines });
  useSectionNav();
  useReveal();
  // First-run steps, each sticky once done: read a line, change the spacing, change the passage.
  const [tried, setTried] = useState({ read: false, spaced: false, picked: false });
  const didRead = session.start !== null || session.active > 0;
  const didSpace = distance !== START_CM;
  const didPick = !(origin.kind === 'reading' && origin.id === FIRST.id);
  useEffect(() => {
    setTried(t => (t.read || !didRead) && (t.spaced || !didSpace) && (t.picked || !didPick) ? t : { read: t.read || didRead, spaced: t.spaced || didSpace, picked: t.picked || didPick });
  }, [didRead, didSpace, didPick]);
  useEffect(() => {
    const button = document.getElementById('open-pdf');
    const open = () => window.dispatchEvent(new CustomEvent(OPEN_PDF));
    button?.addEventListener('click', open);
    return () => button?.removeEventListener('click', open);
  }, []);

  const move = direction => {
    const now = performance.now();
    if (session.start === null && direction > 0 && session.active < lines.length - 1) setLogDistance(Math.round(distance));
    setSession(s => {
      const active = Math.min(Math.max(0, lines.length - 1), Math.max(0, s.active + direction));
      if (active === s.active) return s;
      const up = active < s.active;
      const regressions = s.regressions + Number(up);
      const back = s.back.slice();
      if (up) back[s.active] = (back[s.active] || 0) + 1;
      if (s.start === null) return direction > 0 ? { ...s, active, start: now, from: active, furthest: active, regressions, arrived: now, back } : { ...s, active, regressions, back };
      const dwell = s.dwell.slice();
      dwell[s.active] = (dwell[s.active] || 0) + (now - s.arrived);
      return { ...s, active, elapsed: now - s.start, furthest: Math.max(s.furthest, active), regressions, arrived: now, dwell, back };
    });
  };
  const changeText = (value, from = { kind: 'typed' }) => {
    const known = readingFor(value);
    setText(value);
    setOrigin(known ? { kind: 'reading', id: known.id } : from);
    if (known) setLastReading(known.id);
    setSession(fresh(0, phraseLines(value).length));
    setLogDistance(null);
  };
  const pickReading = id => {
    const r = byId(id);
    if (!r) return;
    changeText(r.text, { kind: 'reading', id });
    const url = new URL(location.href);
    url.searchParams.set('reading', id);
    history.replaceState(null, '', url);
  };
  const changeDistance = value => { setDistance(Math.max(30, Math.min(100, Math.round(value)))); setSession(s => fresh(s.active, lines.length)); setLogDistance(null); };
  // Left and right arrows turn the dial from anywhere on the page, as the keyboard panel says, unless the focus is
  // in a control that uses those keys itself (a field, a tab row, the compare divider) or the camera sets the distance.
  const nudge = useRef(null);
  nudge.current = step => {
    if (estimate !== null) return;
    setDistance(d => Math.max(30, Math.min(100, Math.round(d + step))));
    setSession(s => fresh(s.active, lines.length));
    setLogDistance(null);
  };
  useEffect(() => {
    const onKey = event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
      const t = event.target;
      if (t instanceof Element && t.closest('input,textarea,select,[contenteditable="true"],[role="slider"],[role="tab"],[role="tablist"],[role="radio"],[role="radiogroup"]')) return;
      event.preventDefault();
      nudge.current(event.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const restoreDistance = value => { changeDistance(value); setEstimate(null); resetCamera(key => key + 1); };
  const restart = () => { setSession(fresh(0, lines.length)); setLogDistance(null); };
  const wordsAdvanced = lines.slice(session.from, session.furthest).reduce((total, l) => total + l.words, 0);
  // Pace in words a minute, held at PACE_CAP: tapping through lines faster than anyone reads is skimming, not a pace.
  const pace = session.elapsed >= 1000 && wordsAdvanced ? Math.min(PACE_CAP, Math.round(wordsAdvanced * 60000 / session.elapsed)) : null;
  const lineHeight = Math.max(result.rowPitch, result.fontSize * 1.35);
  const family = (TYPEFACES.find(t => t.value === typeface) || TYPEFACES[0]).family;

  const exportSheet = () => {
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FoveaMask reading sheet</title><style>body{margin:2rem auto;padding:1rem;max-width:52rem;color:#1d1b17;background:#fbf8f2;font-family:${EXPORT_FONT[typeface]};font-size:${result.fontSize}px;letter-spacing:${result.letterGap}px;line-height:${lineHeight}px;overflow-wrap:anywhere}p{margin:.2em 0}h1{font-size:1rem;letter-spacing:0;color:#776f62;font-weight:400}</style><main><h1>Reading sheet, spaced for ${result.distance} cm</h1>${result.lines.map(l => `<p>${escape(l.text)}</p>`).join('')}</main></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'foveamask-reading-sheet.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onTask = useCallback(task => setTasks(t => ({ ...t, [task.id]: { ...task, at: Date.now() } })), []);
  const dismiss = useCallback(id => { if (id === 'pdf') setTasks(t => { const n = { ...t }; delete n[id]; return n; }); }, []);
  const [cameraAt, setCameraAt] = useState(0);
  const onCamera = useCallback(status => { setCamera(status); setCameraAt(Date.now()); }, []);
  // A failed PDF read stays in the island for eight seconds; the page itself keeps the full message.
  useEffect(() => {
    const timers = Object.values(tasks).filter(t => t.status === 'error').map(t => setTimeout(() => setTasks(s => {
      if (s[t.id]?.at !== t.at) return s;
      const n = { ...s };
      delete n[t.id];
      return n;
    }), 8000));
    return () => timers.forEach(clearTimeout);
  }, [tasks]);

  // The status island: what the spacing is following now, then any work in flight, newest last (the one it shows).
  const island = [{ id: 'spacing', status: 'done', label: `Spaced for ${distance} cm`, detail: estimate !== null ? 'by camera' : 'by dial', at: 0 }];
  const cam = camera.phase;
  if (cam === 'asking') island.push({ id: 'camera', status: 'running', label: 'Asking for the camera' });
  if (cam === 'loading') island.push({ id: 'camera', status: 'running', label: 'Loading face tracking' });
  if (cam === 'live') island.push(camera.calibrated
    ? { id: 'camera', status: camera.face ? 'done' : 'running', label: camera.face ? 'Camera tracking' : 'Face out of view', detail: `${distance} cm` }
    : { id: 'camera', status: camera.face ? 'done' : 'running', label: camera.face ? 'Face found' : 'Looking for your face', detail: camera.face ? 'calibrate next' : undefined });
  if (cam === 'denied' || cam === 'unavailable' || cam === 'failed' || cam === 'ended') island.push({ id: 'camera', status: 'error', label: cam === 'denied' ? 'Camera blocked' : cam === 'unavailable' ? 'No camera found' : cam === 'ended' ? 'Camera disconnected' : 'Camera did not start', detail: 'dial still works' });
  if (island.length > 1) island[1].at = cameraAt;
  if (tasks.pdf) island.push(tasks.pdf);
  island.sort((a, b) => a.at - b.at);

  const reading = origin.kind === 'reading' ? byId(origin.id) : null;
  const title = origin.kind === 'pdf' ? origin.name.replace(/\.pdf$/i, '') : reading ? reading.title : 'Your text';
  const source = reading ? (reading.source ? <>after <a href={reading.source}>Whitney and Levi, 2011</a>, paraphrased</> : 'a sample reading written for FoveaMask') : origin.kind === 'pdf' ? 'from your PDF, read on this device' : 'typed or pasted';
  const pageLabel = reading ? reading.course : origin.kind === 'pdf' ? 'Your PDF' : 'Your text';

  const slot = id => document.getElementById(id);
  const statusSlot = slot('status-slot'), anatomySlot = slot('anatomy'), angleSlot = slot('angle-slot'), toolsSlot = slot('reading-tools');
  const badgeRead = slot('badge-read'), badgeText = slot('badge-text'), badgeSessions = slot('badge-sessions');
  const liveType = slot('live-type'), liveGap = slot('live-gap'), livePitch = slot('live-pitch'), liveFocus = slot('live-focus');
  const pad2 = n => String(n).padStart(2, '0');

  return <>
    <section className="workspace" id="read" aria-label="Reader">
      <FirstRun {...tried} />
      <ReadingSheet text={text} pageLabel={pageLabel} readings={READINGS} readingId={reading?.id ?? ''} pickReading={pickReading} lines={lines} result={result} typeface={typeface} setTypeface={setTypeface} title={title} source={source} move={move} restart={restart} canRestart={session.active !== 0 || session.start !== null} session={session} distance={distance} onFit={setFit} />
      <DistanceCard start={START_CM} distance={distance} estimate={estimate} changeDistance={changeDistance}
        camera={<FaceControls key={cameraKey} distance={manualDistance} setEstimate={setEstimate} move={move} lockDistance={() => restoreDistance(distance)} onStatus={onCamera} />} />
      <SpacingCard distance={distance} result={result} />
      <ReadingCard pace={pace} regressions={session.regressions} words={wordsAdvanced} session={session} />
    </section>
    {statusSlot && createPortal(<Part id="status-island"><StatusIsland tasks={island} onDismiss={dismiss} /></Part>, statusSlot)}
    {badgeRead && lines.length > 0 && createPortal(<span className="num">{pad2(result.active + 1)}/{pad2(lines.length)}</span>, badgeRead)}
    {badgeText && createPortal(<span className="num">{lines.length}</span>, badgeText)}
    {badgeSessions && saved > 0 && createPortal(<span className="num">{saved}</span>, badgeSessions)}
    {angleSlot && createPortal(<AngleDiagram distance={distance} pitch={result.rowPitch} />, angleSlot)}
    {liveType && createPortal(<>{result.fontSize.toFixed(1)} px at {distance} cm</>, liveType)}
    {liveGap && createPortal(<>{result.letterGap.toFixed(1)} px at {distance} cm</>, liveGap)}
    {livePitch && createPortal(<>{lineHeight.toFixed(1)} px at {distance} cm</>, livePitch)}
    {liveFocus && lines.length > 0 && createPortal(<>now line {result.active + 1} of {lines.length}</>, liveFocus)}
    {anatomySlot && createPortal(<Anatomy lines={lines} result={result} typeface={typeface} distance={distance} />, anatomySlot)}
    {toolsSlot && createPortal(<>
      <TextSection text={text} changeText={value => changeText(value)} restore={() => pickReading(lastReading)} isBundled={!!reading} restoreLabel={byId(lastReading).course}
        lines={lines} result={result} exportSheet={exportSheet} onTask={onTask}
        onImport={(value, name) => { changeText(value, { kind: 'pdf', name }); requestAnimationFrame(() => { document.getElementById('read')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); document.getElementById('result')?.focus({ preventScroll: true }); }); }} />
      <CompareSection lines={lines} result={result} family={family} />
      <ReadingLog distance={logDistance} pace={pace} backward={session.regressions} restoreDistance={restoreDistance} renderCopy={(code, fieldId) => <RecoveryCopy code={code} fieldId={fieldId} />} renderTabs={renderLogTabs} onTask={onTask} onCount={setSaved} />
    </>, toolsSlot)}
  </>;
}

createRoot(document.getElementById('app')).render(<App />);
