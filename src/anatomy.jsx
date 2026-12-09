import React, { useEffect, useId, useState } from 'react';
import { Part } from './part.jsx';
import { AnnotatedPlate } from './parts/awa-vitrine-annotated-plate/author/src/registry/sections/annotated-plate/AnnotatedPlate';

const CANVAS_FONT = { sans: '"Geist", system-ui, sans-serif', serif: '"Newsreader", Georgia, serif', mono: '"JetBrains Mono", ui-monospace, monospace' };

// Re-measure once web fonts arrive, so the figure's letters sit where the real ones do.
function useFontEpoch() {
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const bump = () => setEpoch(e => e + 1);
    document.fonts?.ready.then(bump);
    document.fonts?.addEventListener?.('loadingdone', bump);
    return () => document.fonts?.removeEventListener?.('loadingdone', bump);
  }, []);
  return epoch;
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 720px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)');
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

let ctx = null;
function widths(text, px, typeface) {
  if (!ctx) ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `400 ${px}px ${CANVAS_FONT[typeface] || CANVAS_FONT.sans}`;
  return Array.from(text, ch => ctx.measureText(ch).width);
}

// Figure 1: the line in focus, magnified, with its three measurements drawn on it as dimension lines, the next
// line dimmed under it and a 10 px scale bar. Everything comes from the live spacing and the reader's own line.
export default function Anatomy({ lines, result, typeface, distance }) {
  useFontEpoch();
  const narrow = useNarrow();
  const uid = useId().replace(/:/g, '');
  const W = narrow ? 440 : 1100, H = narrow ? 330 : 300;
  const active = result.active;
  const focus = lines[active]?.text || 'Reading';
  const next = lines[active + 1]?.text || lines[active - 1]?.text || '';
  const firstWord = focus.split(/\s+/)[0] || focus;
  const fs = result.fontSize, gap = result.letterGap;
  const lh = Math.max(result.rowPitch, fs * 1.35);
  const raised = lh > result.rowPitch + 0.05;
  const wFirst = widths(firstWord, fs, typeface);
  const real = wFirst.reduce((a, b) => a + b + gap, 0);
  const s = Math.max(1, Math.min(narrow ? 3.2 : 4.2, (narrow ? 200 : 420) / Math.max(real, 1), (H - 120) / (fs + lh)));
  const em = fs * s, gp = gap * s, lhs = lh * s;
  const x0 = narrow ? 104 : 250;
  const block = 46 + em + lhs;
  const top = Math.max(8, (H - 30 - block) / 2);
  const yF = top + 46 + 0.8 * em;
  const yN = yF + lhs;
  const emTop = yF - 0.8 * em;
  const lineTop = yF - lhs / 2 - 0.35 * em;
  const gx1 = x0 + wFirst[0] * s, gx2 = gx1 + gp;
  const yDim = emTop - 18;
  const xr = W - (narrow ? 74 : 108);
  const fadeFrom = xr - (narrow ? 120 : 250);
  const fmt = v => v.toFixed(1);
  const bar = 10 * s;

  const parts = [
    { id: 'type', term: 'Type size', note: <>0.58° of your view. At <b>{distance} cm</b> that is <b>{fmt(fs)} px</b>{distance * Math.tan(0.58 * Math.PI / 180) / (2.54 / 96) < 16 ? ', held at the 16 px floor' : ''}.</>, box: [x0 - 62, emTop - 6, 44, em + 12] },
    { id: 'gap', term: 'Letter gap', note: <>Half of a 0.4° letter offset: 0.2°, or <b>{fmt(gap)} px</b> added after every letter.</>, box: [gx1 - 34, yDim - 6, gp + 46, yF - yDim + 6] },
    { id: 'pitch', term: 'Line pitch', note: raised ? <>1° would be {fmt(result.rowPitch)} px, so the pitch is raised to 1.35 times the type: <b>{fmt(lh)} px</b>.</> : <>Half of a 2° line offset: 1°, or <b>{fmt(lh)} px</b> from one baseline to the next.</>, box: [xr + 18, yF + 6, W - xr - 22, lhs - 12] },
    { id: 'mask', term: 'The mask', note: <>The line you are on stays at full strength. The next line out drops to 36 percent, the ones beyond to 23 and 15.</>, box: [x0 - 62, yN - 0.8 * em - 6, fadeFrom - x0 + 62, em + 12] }
  ];

  return <Part id="awa-vitrine-annotated-plate">
    <div style={{ '--read': `var(--${typeface === 'serif' ? 'serif-read' : typeface === 'mono' ? 'mono' : 'sans'})` }}>
      <AnnotatedPlate
        figure="Fig. 1"
        caption={`Your line at ${distance} cm, drawn ${s.toFixed(1)} times life size. Point at a note to find it on the figure.`}
        size={[W, H]}
        parts={parts}
      >
        <svg className="fig" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`The line “${focus}” at ${fmt(fs)} pixel type with ${fmt(gap)} pixel letter gaps and a ${fmt(lh)} pixel line pitch, the next line dimmed below it.`}>
          <defs>
            <linearGradient id={`${uid}-fade`} x1={fadeFrom} x2={xr - 30} y1="0" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#000" />
            </linearGradient>
            <mask id={`${uid}-text`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
              <rect width={W} height={H} fill={`url(#${uid}-fade)`} />
            </mask>
          </defs>
          <rect className="bandfill" x="0" y={lineTop} width={W} height={lhs} />
          <line className="bandedge" x1="0" y1={lineTop} x2={W} y2={lineTop} />
          <line className="bandedge" x1="0" y1={lineTop + lhs} x2={W} y2={lineTop + lhs} />
          <line className="guide" x1={x0 - 34} y1={yF} x2={xr + 16} y2={yF} />
          <line className="guide" x1={x0 - 34} y1={yN} x2={xr + 16} y2={yN} />
          <line className="guide" x1={x0 - 34} y1={emTop} x2={gx2 + 40} y2={emTop} />
          <rect className="gapfill" x={gx1} y={emTop} width={gp} height={yF - emTop} />
          <g mask={`url(#${uid}-text)`}>
            <text className="t-read" x={x0} y={yF} fontSize={em} letterSpacing={gp}>{focus}</text>
            {next && <text className="t-read t-dim" x={x0} y={yN} fontSize={em} letterSpacing={gp}>{next}</text>}
          </g>
          {/* type size */}
          <line className="dimline" x1={x0 - 34} y1={emTop} x2={x0 - 34} y2={yF + 0.2 * em} />
          <line className="dimline" x1={x0 - 40} y1={emTop} x2={x0 - 28} y2={emTop} />
          <line className="dimline" x1={x0 - 40} y1={yF + 0.2 * em} x2={x0 - 28} y2={yF + 0.2 * em} />
          <text className="dimtext" x={x0 - 48} y={emTop + 0.5 * em + 4} textAnchor="end">{fmt(fs)} px</text>
          {/* letter gap */}
          <line className="dimline" x1={gx1} y1={yDim} x2={gx2} y2={yDim} />
          <line className="dimline" x1={gx1} y1={yDim - 6} x2={gx1} y2={yDim + 6} />
          <line className="dimline" x1={gx2} y1={yDim - 6} x2={gx2} y2={yDim + 6} />
          <text className="dimtext" x={(gx1 + gx2) / 2} y={yDim - 10} textAnchor="middle">{fmt(gap)} px</text>
          {/* line pitch */}
          <line className="dimline" x1={xr} y1={yF} x2={xr} y2={yN} />
          <line className="dimline" x1={xr - 6} y1={yF} x2={xr + 6} y2={yF} />
          <line className="dimline" x1={xr - 6} y1={yN} x2={xr + 6} y2={yN} />
          <text className="dimtext" x={xr + 12} y={(yF + yN) / 2 + 4}>{fmt(lh)} px</text>
          {/* scale bar */}
          <line className="ruler" x1={x0} y1={H - 16} x2={x0 + bar} y2={H - 16} />
          <line className="ruler" x1={x0} y1={H - 20} x2={x0} y2={H - 12} />
          <line className="ruler" x1={x0 + bar} y1={H - 20} x2={x0 + bar} y2={H - 12} />
          <text className="ruler-text" x={x0 + bar + 8} y={H - 12}>10 px on screen</text>
        </svg>
      </AnnotatedPlate>
    </div>
  </Part>;
}
