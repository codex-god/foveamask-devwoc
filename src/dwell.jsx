import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';

// A clock that ticks only while a measurement is running and the page is visible.
export function useNow(running) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!running) return undefined;
    const tick = () => { if (!document.hidden) setNow(performance.now()); };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [running]);
  return running ? now : performance.now();
}

export const clock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Elapsed time since the first forward move, with a live dot while it runs.
export function Clock({ start }) {
  const now = useNow(start !== null);
  const running = start !== null;
  return <span className="clock" data-running={running || undefined} aria-label={running ? `Elapsed ${clock(now - start)}` : 'Timer not started'}>
    {running ? <span className="dot dot-live" aria-hidden="true" /> : <Timer className="i" aria-hidden="true" />}
    <span className="num">{running ? clock(now - start) : '0:00'}</span>
  </span>;
}

const seconds = ms => (ms / 1000).toFixed(1);

// Time spent on each line of the passage, measured from the reader's own moves. One bar per line: the line in
// focus is the brand colour and grows while you stay on it; a line you moved back from is marked at its foot.
export default function DwellStrip({ lines, session }) {
  const running = session.start !== null;
  const now = useNow(running);
  const [hover, setHover] = useState(null);
  const n = lines.length;
  if (!n) return null;
  const values = Array.from({ length: n }, (_, i) => (session.dwell[i] || 0) + (running && i === session.active ? now - session.arrived : 0));
  const top = Math.max(4000, ...values);
  const total = running ? now - session.start : 0;
  const read = values.filter(v => v > 0).length;
  const spoken = running ? `${read} of ${n} lines timed.` : 'Timing starts at your first move to the next line.';
  const tip = hover === null ? null : (() => {
    const back = session.back[hover] || 0;
    const v = values[hover];
    return <span className="dwell-tip" style={{ left: `${((hover + 0.5) / n) * 100}%` }}>
      <b>Line {hover + 1}</b> {v > 0 ? `${seconds(v)} s` : 'not timed'}{back ? `, went back ${back === 1 ? 'once' : `${back} times`}` : ''}
    </span>;
  })();
  return <div className="dwell" role="group" aria-label="Time on each line">
    <div className="dwell-head">
      <span className="dwell-title"><Timer className="i" aria-hidden="true" />Time on each line</span>
      <span className="dwell-meta" aria-hidden="true"><span className="num">{running ? `${read} of ${n} timed` : 'Starts at Next'}</span><span className="num dwell-total" data-running={running || undefined}>{running && <span className="dot dot-live" />}{clock(total)}</span></span>
    </div>
    <div className="dwell-bars" onMouseLeave={() => setHover(null)}>
      <span className="dwell-scale" aria-hidden="true">{Math.round(top / 1000)} s</span>
      {values.map((v, i) => {
        const state = i === session.active ? 'here' : v > 0 ? 'read' : 'ahead';
        return <span key={i} className="dwell-bar" data-state={state} data-back={session.back[i] ? '' : undefined} onMouseEnter={() => setHover(i)}>
          <i style={{ '--h': v > 0 ? `${Math.max(8, (v / top) * 100)}%` : '3px' }} />
        </span>;
      })}
      {tip}
    </div>
    <span className="sr-only" aria-live="polite">{spoken}</span>
  </div>;
}
