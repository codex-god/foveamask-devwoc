import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, CornerLeftUp, Gauge, MoveHorizontal, MoveVertical, Ruler, Type, WholeWord } from 'lucide-react';
import { Part } from './part.jsx';
import DetentDial from './parts/detent-dial/detent-dial';
import { Metric } from './readout.jsx';
import { compute } from './engine.js';

function useMedia(query) {
  const [hit, setHit] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setHit(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return hit;
}

const pitchOf = r => Math.max(r.rowPitch, r.fontSize * 1.35);

// The instrument cards above the sheet: where the spacing comes from (the distance, by dial or camera), what it is
// (type, letter gap, line pitch, each placed between its 30 cm and 100 cm values) and what this reading measured.
export function DistanceCard({ start = 55, distance, estimate, changeDistance, camera }) {
  const tall = useMedia('(min-height: 860px) and (min-width: 1300px)');
  const small = useMedia('(max-width: 860px)');
  const short = useMedia('(max-height: 800px) and (min-width: 1181px)');
  const size = small ? 124 : tall ? 130 : short ? 100 : 116;
  const camOn = estimate !== null;
  return <section className="card card-distance rise" style={{ '--d': '90ms' }} aria-labelledby="m-distance" data-live={camOn || undefined}>
    <div className="dial-box" title={`Turn the dial to the distance from your eyes to the screen. Arrow keys step 1 cm; double-click returns to ${start}.`}>
      <span className="dial-halo" aria-hidden="true" />
      <Part id="detent-dial">
        <DetentDial label={camOn ? 'camera' : 'by hand'} ariaLabel="Viewing distance" min={30} max={100} step={1} defaultValue={start} value={distance} onValueChange={changeDistance} formatValue={v => `${Math.round(v)} cm`} size={size} readOnly={camOn} introFrom={30} />
      </Part>
    </div>
    <div className="dist-side">
      <div className="card-head">
        <span className="tile"><Ruler className="i" aria-hidden="true" /></span>
        <h2 id="m-distance">Viewing distance</h2>
      </div>
      {camera}
    </div>
  </section>;
}

export function SpacingCard({ distance, result }) {
  const floor = result.distance * Math.tan(0.58 * Math.PI / 180) / (2.54 / 96) < 16;
  const lineHeight = pitchOf(result);
  const raised = lineHeight > result.rowPitch + 0.05;
  // The same formulas at the two ends of the dial, so each marker shows where this distance sits.
  const [near, far] = useMemo(() => [compute({ text: '', distance: 30, lines: [] }), compute({ text: '', distance: 100, lines: [] })], []);
  return <section className="card card-spacing rise" style={{ '--d': '150ms' }} aria-labelledby="m-spacing">
    <div className="card-head">
      <span className="tile"><Type className="i" aria-hidden="true" /></span>
      <h2 id="m-spacing">Spacing at <span className="num">{distance}</span> cm</h2>
      <a className="chip chip-link" href="#method" title="How the spacing is set">Bouma’s law<ArrowUpRight className="i" aria-hidden="true" /></a>
    </div>
    <div className="metrics">
      <Metric icon={Type} label="Type size" value={result.fontSize} decimals={1} unit="px" sub={floor ? '16 px floor' : '0.58° of view'} spoken={`Type size ${result.fontSize.toFixed(1)} pixels`}
        range={{ min: near.fontSize, max: far.fontSize, label: `From ${near.fontSize.toFixed(1)} px at 30 cm to ${far.fontSize.toFixed(1)} px at 100 cm` }} delay={120} />
      <Metric icon={MoveHorizontal} label="Letter gap" value={result.letterGap} decimals={1} unit="px" sub={`0.2°, ${result.letterArcMin}′`} spoken={`Letter gap ${result.letterGap.toFixed(1)} pixels`}
        range={{ min: near.letterGap, max: far.letterGap, label: `From ${near.letterGap.toFixed(1)} px at 30 cm to ${far.letterGap.toFixed(1)} px at 100 cm` }} delay={200} />
      <Metric icon={MoveVertical} label="Line pitch" value={lineHeight} decimals={1} unit="px" sub={raised ? '1.35 × type' : `1°, ${result.rowArcMin}′`} spoken={`Line pitch ${lineHeight.toFixed(1)} pixels`}
        range={{ min: pitchOf(near), max: pitchOf(far), label: `From ${pitchOf(near).toFixed(1)} px at 30 cm to ${pitchOf(far).toFixed(1)} px at 100 cm` }} delay={280} />
    </div>
  </section>;
}

export const PACE_CAP = 600;

export function ReadingCard({ pace, regressions, words, session }) {
  return <section className="card card-reading rise" style={{ '--d': '210ms' }} aria-labelledby="m-reading">
    <div className="card-head">
      <span className="tile"><Activity className="i" aria-hidden="true" /></span>
      <h2 id="m-reading">This reading</h2>
    </div>
    <div className="metrics">
      <Metric icon={Gauge} label="Pace" value={pace ?? 0} idle={pace === null} unit={pace >= PACE_CAP ? '+ wpm' : 'wpm'} sub={pace === null ? 'starts at Next' : pace >= PACE_CAP ? 'skimming' : 'words a minute'} spoken={pace === null ? 'Pace is measured from your first move to the next line' : pace >= PACE_CAP ? `Pace over ${PACE_CAP} words a minute, skimming` : `Pace ${pace} words a minute`} delay={160} />
      <Metric icon={CornerLeftUp} label="Back" value={regressions} sub="up a line" spoken={`${regressions} backward moves`} delay={240} />
      <Metric icon={WholeWord} label="Words" value={words} sub="since start" spoken={`${words} words advanced`} delay={320} />
    </div>
  </section>;
}

// Eye, screen and the 1° line pitch between them. The angle never changes; the farther the screen, the more
// pixels it covers. The cone is drawn wider than 1° so it can be seen. Light runs along the rays.
export function AngleDiagram({ distance, pitch }) {
  const narrow = useMedia('(max-width: 640px)');
  const W = narrow ? 330 : 520;
  const eyeX = 26, y = 46;
  const sx = (narrow ? 74 : 90) + ((distance - 30) / 70) * (narrow ? 170 : 330);
  const half = (sx - eyeX) * Math.tan(7 * Math.PI / 180);
  return <figure className="angle-fig">
    <svg className="angle" viewBox={`0 0 ${W} 104`} preserveAspectRatio="xMinYMid meet" role="img" aria-label={`At ${distance} centimetres, one degree covers ${pitch.toFixed(1)} pixels on the screen.`}>
      <polygon className="cone" points={`${eyeX},${y} ${sx},${y - half} ${sx},${y + half}`} />
      <line className="ray" x1={eyeX} y1={y} x2={sx} y2={y - half} />
      <line className="ray" x1={eyeX} y1={y} x2={sx} y2={y + half} />
      <line className="ray-flow" x1={sx} y1={y - half} x2={eyeX} y2={y} />
      <line className="ray-flow" x1={sx} y1={y + half} x2={eyeX} y2={y} />
      <ellipse className="eye" cx={eyeX - 7} cy={y} rx="13" ry="13" />
      <circle className="pupil" cx={eyeX} cy={y} r="4.4" />
      <line className="screen" x1={sx} y1="6" x2={sx} y2="84" />
      <line className="pitch" x1={sx} y1={y - half} x2={sx} y2={y + half} />
      <text className="t-strong" x={Math.min(sx + 10, W - 66)} y={y + 6}>{pitch.toFixed(1)} px</text>
      <text x={eyeX + 22} y={y - 10}>1°</text>
      <line className="dim" x1={eyeX} y1="98" x2={sx} y2="98" />
      <line className="dim" x1={eyeX} y1="93" x2={eyeX} y2="103" />
      <line className="dim" x1={sx} y1="93" x2={sx} y2="103" />
      <text x={(eyeX + sx) / 2} y="92" textAnchor="middle">{distance} cm</text>
    </svg>
    <figcaption>One degree of your view, from your eye to the screen. Turn the dial and the screen moves: the angle stays, the pixels grow.</figcaption>
  </figure>;
}
