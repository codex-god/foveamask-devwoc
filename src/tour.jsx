import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';

const KEY = 'foveamask-first-run-v1';
const seen = () => { try { return localStorage.getItem(KEY) === 'done'; } catch { return false; } };
const remember = () => { try { localStorage.setItem(KEY, 'done'); } catch { /* private mode: the strip just returns next visit */ } };

// Three things to try on a first visit. Each one ticks itself when it is done; the strip leaves once all three are,
// or when it is closed, and does not come back in this browser. The camera is never one of them.
export default function FirstRun({ read, spaced, picked }) {
  const [open, setOpen] = useState(() => !seen());
  const steps = [
    { id: 'read', done: read, body: <>Press <kbd>↓</kbd> to read on</> },
    { id: 'space', done: spaced, body: <>Turn the dial: the gaps follow you</> },
    { id: 'pick', done: picked, body: <>Pick a reading or open a PDF</> }
  ];
  const count = steps.filter(s => s.done).length;
  useEffect(() => {
    if (!open || count < steps.length) return undefined;
    const t = setTimeout(() => { remember(); setOpen(false); }, 2200);
    return () => clearTimeout(t);
  }, [open, count, steps.length]);
  if (!open) return null;
  const close = () => { remember(); setOpen(false); };
  return <section className="first-run" aria-label="Try FoveaMask in three steps" data-complete={count === steps.length || undefined}>
    <p className="fr-count"><b className="num">{count}</b>/{steps.length}<span>Try it</span></p>
    <ol className="fr-steps">
      {steps.map((s, i) => <li key={s.id} data-done={s.done || undefined}>
        <span className="fr-tick" aria-hidden="true">{s.done ? <Check className="i" /> : i + 1}</span>
        <span className="fr-body">{s.body}<span className="sr-only">{s.done ? ', done' : ''}</span></span>
      </li>)}
    </ol>
    <button type="button" className="fr-close" onClick={close} aria-label="Close the three steps"><X className="i" aria-hidden="true" /></button>
  </section>;
}
