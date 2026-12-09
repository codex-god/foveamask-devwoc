import React, { useLayoutEffect, useRef, useState } from 'react';
import { ChevronsLeftRight, Columns2, Download, Eye, EyeOff, FileText, PencilLine, RotateCcw } from 'lucide-react';
import { Part } from './part.jsx';
import PdfImport from './pdf-import.jsx';
import StatusButton from './parts/an3-status-button/animata/button/status-button';
import { ImageComparison, ImageComparisonPane, ImageComparisonSlider } from './parts/mix3-motion-image-comparison/components/core/image-comparison';

export function SectionHead({ icon: Icon, eyebrow, title, id, lede }) {
  return <header className="section-head">
    <span className="tile tile-lg"><Icon className="i" aria-hidden="true" /></span>
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id}>{title}</h2>
    </div>
    {lede && <p className="section-lede">{lede}</p>}
  </header>;
}

// The passage: type or paste it, open a course PDF, and take it away as a spaced sheet. The section is "text";
// the field keeps the id "passage" (one element per id).
export function TextSection({ text, changeText, restore, isBundled, restoreLabel, lines, result, exportSheet, onImport, onTask }) {
  const words = lines.reduce((a, l) => a + l.words, 0);
  return <section className="section" id="text" aria-labelledby="text-title">
    <SectionHead icon={FileText} eyebrow="Your text" title="Bring your own text" id="text-title"
      lede="Paste a reading, or open the PDF your course gave you. FoveaMask breaks it into short phrase lines and sets them for your distance. You can take the spaced version with you as a web page." />
    <div className="text-grid">
      <div className="card card-editor">
        <div className="card-head">
          <span className="tile"><PencilLine className="i" aria-hidden="true" /></span>
          <h3><label htmlFor="passage">Your passage</label></h3>
          <span className="chip"><span className="num">{words}</span> words<span className="chip-sep" aria-hidden="true" /><span className="num">{lines.length}</span> lines</span>
        </div>
        <textarea id="passage" className="manuscript" rows={9} value={text} onChange={event => changeText(event.target.value)} spellCheck={false} />
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={restore} disabled={isBundled}><RotateCcw className="i" aria-hidden="true" />Back to {restoreLabel}</button>
          {isBundled && <span className="muted">A course reading. Type over it, paste your own, or pick another above the sheet.</span>}
        </div>
      </div>
      <div className="stack">
        <div className="card card-pdf">
          <PdfImport onImport={onImport} onTask={onTask} />
        </div>
        <div className="card card-export">
          <div className="card-head">
            <span className="tile"><Download className="i" aria-hidden="true" /></span>
            <h3>Take it with you</h3>
            <span className="chip">HTML sheet</span>
          </div>
          <p className="muted card-copy">The passage with your letter gap, type size and line pitch, as a page that opens in any browser and prints.</p>
          <Part id="an3-status-button">
            <StatusButton
              key={`${result.lines.length}-${result.distance}`}
              onDownload={exportSheet}
              sheet={{ lines: result.lines.length, distance: result.distance }}
              disabled={!lines.length}
              idleLabel={`Download ${result.lines.length} ${result.lines.length === 1 ? 'line' : 'lines'} as HTML`}
              doneLabel="Sheet saved"
              doneMessage={sheet => `We prepared ${sheet.lines} ${sheet.lines === 1 ? 'line' : 'lines'} for reading at ${sheet.distance} cm. Check your browser’s downloads.`}
              failMessage="The sheet could not be prepared. Try again."
            />
          </Part>
        </div>
      </div>
    </div>
  </section>;
}

// The mask, off and on: the same lines at the reader's spacing in both panes, so the divider cuts through the same
// words. Left of it every line is at full strength; right of it only the line in focus is, and the rest are dimmed.
export function CompareSection({ lines, result, family }) {
  const ref = useRef(null);
  const [height, setHeight] = useState(280);
  const a = result.active;
  const from = Math.max(0, Math.min(a - 1, lines.length - 5));
  const rows = [0, 1, 2, 3, 4].map(k => from + k).filter(i => i >= 0 && i < lines.length);
  const lineHeight = Math.max(result.rowPitch, result.fontSize * 1.35);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setHeight(Math.max(240, Math.min(560, el.scrollHeight + 92)));
  }, [lines, result.fontSize, result.letterGap, lineHeight, family, a]);
  if (!lines.length) return null;
  const style = { fontSize: result.fontSize, letterSpacing: result.letterGap, lineHeight: `${lineHeight}px`, fontFamily: family };
  const dim = i => Math.min(3, Math.abs(i - a));
  return <section className="section" id="compare" aria-labelledby="compare-title">
    <SectionHead icon={Columns2} eyebrow="Mask on and off" title="The mask, off and on" id="compare-title"
      lede="Drag the divider, or focus it and use the arrow keys. Both sides use your spacing; only the mask changes." />
    <div className="card compare">
      <Part id="mix3-motion-image-comparison" className="compare-wrap">
        <div style={{ '--compare-h': `${height}px` }}>
          <ImageComparison className="compare-frame" initial={50} label="Compare the passage without and with the mask" springOptions={{ bounce: 0, duration: 0.25 }}>
            <ImageComparisonPane position="right" className="compare-pane off">
              {rows.map(i => <p key={i} style={style}>{lines[i].text}</p>)}
            </ImageComparisonPane>
            <ImageComparisonPane position="left" className="compare-pane on">
              <div ref={ref}>
                {rows.map(i => <p key={i} className={i === a ? 'focus' : undefined} data-d={dim(i)} style={style}>{lines[i].text}</p>)}
              </div>
            </ImageComparisonPane>
            <span className="compare-tag left"><EyeOff className="i" aria-hidden="true" />Mask off</span>
            <span className="compare-tag right"><Eye className="i" aria-hidden="true" />Mask on, line {a + 1}</span>
            <ImageComparisonSlider className="compare-handle"><span><ChevronsLeftRight className="i" aria-hidden="true" /></span></ImageComparisonSlider>
          </ImageComparison>
        </div>
      </Part>
      <div className="compare-cap"><span>Same lines, same spacing: <b className="num">{result.fontSize.toFixed(1)} px</b> type, <b className="num">{result.letterGap.toFixed(1)} px</b> gaps, <b className="num">{lineHeight.toFixed(1)} px</b> pitch.</span><span>Left of the divider every line is at full strength. Right of it only the line you are on.</span></div>
    </div>
  </section>;
}
