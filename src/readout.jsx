import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SlidingNumber } from './parts/mix3-motion-sliding-number/components/core/sliding-number';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOut = t => 1 - Math.pow(1 - t, 3);

// Rolling digits (the licensed Sliding Number) for the line counter. Screen readers get the caller's plain text.
export function Digits({ value, decimals, pad }) {
  return <span className="digits" aria-hidden="true"><SlidingNumber value={value} decimals={decimals} padStart={pad} /></span>;
}

// A number that counts to the value the page computed: from zero on first paint, then from wherever it stands to
// each new value. One text node, so what a reader or a screen capture reads is always a plain number.
export function CountUp({ value, decimals = 0, duration = 900, delay = 0 }) {
  const [shown, setShown] = useState(() => (reduced() ? value : 0));
  const from = useRef(reduced() ? value : 0);
  const frame = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(frame.current);
    if (reduced()) { from.current = value; setShown(value); return undefined; }
    const start = from.current;
    if (start === value) { setShown(value); return undefined; }
    let t0 = null;
    const wait = from.current === 0 && delay ? delay : 0;
    const step = now => {
      if (t0 === null) t0 = now + wait;
      const k = Math.min(1, Math.max(0, (now - t0) / duration));
      const v = start + (value - start) * easeOut(k);
      from.current = v;
      setShown(v);
      if (k < 1) frame.current = requestAnimationFrame(step);
      else from.current = value;
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [value, decimals, duration, delay]);
  return <span className="count num" aria-hidden="true">{Number(shown).toFixed(decimals)}</span>;
}

// Where a value sits between what the same formula gives at 30 cm and at 100 cm. The marker slides as the dial turns.
export function RangeBar({ min, max, value, label }) {
  const at = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return <span className="range" title={label} aria-hidden="true" style={{ '--at': at }}>
    <span className="range-fill" /><span className="range-knob" />
  </span>;
}

// One instrument tile: an icon and a label, the number counting to its value, its unit and a line of context.
export function Metric({ icon: Icon, label, value, decimals = 0, unit, sub, idle, spoken, range, delay = 0, tone }) {
  return <div className="metric" data-idle={idle || undefined} data-tone={tone}>
    <span className="metric-label">{Icon && <Icon className="i" aria-hidden="true" />}{label}</span>
    <span className="metric-val">
      {idle ? <span className="idle-mark" aria-hidden="true"><i /><i /><i /></span> : <CountUp value={value} decimals={decimals} delay={delay} />}
      {unit && <span className="metric-unit" data-plus={unit.startsWith('+') || undefined} aria-hidden="true">{unit}</span>}
      <span className="sr-only">{spoken}</span>
    </span>
    {sub && <span className="metric-sub">{sub}</span>}
    {range && <RangeBar {...range} value={value} />}
  </div>;
}

// A segmented control with a sliding thumb (the reading typeface).
export function Segmented({ label, value, options, onChange }) {
  const refs = useRef([]);
  const [thumb, setThumb] = useState(null);
  const index = Math.max(0, options.findIndex(o => o.value === value));
  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[index];
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    document.fonts?.ready.then(measure);
  }, [index, options.length]);
  const onKey = event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return <div className="seg" role="radiogroup" aria-label={label} onKeyDown={onKey}>
    {thumb && <span className="seg-thumb" style={{ transform: `translateX(${thumb.left}px)`, width: thumb.width }} aria-hidden="true" />}
    {options.map((o, i) => <button key={o.value} ref={el => { refs.current[i] = el; }} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} className={o.className} onClick={() => onChange(o.value)} title={o.title}>{o.label}</button>)}
  </div>;
}
