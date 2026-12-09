import React, { useEffect, useRef, useState } from 'react';
import { ChartColumn, CloudUpload, DatabaseBackup, History, KeyRound, ListChecks, Save, Undo2 } from 'lucide-react';
import { backUpRows, fetchRows } from './supabase-log.js';
import { SectionHead } from './passage.jsx';
import { Part } from './part.jsx';
import HoldButton from './parts/pk3-kokonut-hold-button/components/kokonutui/hold-button';

const storeKey = 'foveamask-reading-log-v1';
const limit = 12;
const validDistance = cm => Number.isInteger(cm) && cm >= 30 && cm <= 100;
const valid = rows => Array.isArray(rows) && rows.length > 0 && rows.length <= limit && rows.every(row => row && validDistance(row.cm) && [row.pace, row.backward].every(n => Number.isInteger(n) && n >= 0 && n < 1000000));
const clean = rows => rows.map(({ cm, pace, backward }) => ({ cm, pace, backward }));
function load() {
  try { const rows = JSON.parse(localStorage.getItem(storeKey)); return valid(rows) ? clean(rows) : []; }
  catch { return []; }
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

// Pace for each saved reading, oldest on the left, the newest in the brand colour. Every number is the reader's own.
function PaceChart({ rows }) {
  const list = rows.slice().reverse();
  const W = useNarrow() ? 340 : 560, H = 210, top = 26, base = 160, gap = 14;
  const max = Math.max(...list.map(r => r.pace), 1);
  const bw = Math.min(56, (W - gap * (list.length - 1)) / list.length);
  const x0 = (W - (bw * list.length + gap * (list.length - 1))) / 2;
  return <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Words a minute for ${list.length} saved ${list.length === 1 ? 'reading' : 'readings'}, oldest first: ${list.map(r => `${r.pace} at ${r.cm} centimetres`).join(', ')}.`}>
    <line className="axis" x1="0" y1={base + 0.5} x2={W} y2={base + 0.5} />
    {list.map((r, i) => {
      const h = Math.max(3, (r.pace / max) * (base - top));
      const x = x0 + i * (bw + gap);
      const latest = i === list.length - 1;
      return <g key={i} className="bar-g" style={{ '--i': i }}>
        <rect className={latest ? 'bar latest' : 'bar'} x={x} y={base - h} width={bw} height={h} rx="5" />
        {r.backward > 0 && <rect className="back" x={x} y={base - Math.min(h, r.backward * 4)} width={bw} height={Math.min(h, r.backward * 4)} rx="1" />}
        <text className="bar-val" x={x + bw / 2} y={base - h - 8} textAnchor="middle">{r.pace}</text>
        <text x={x + bw / 2} y={base + 18} textAnchor="middle">{r.cm} cm</text>
        <text x={x + bw / 2} y={base + 32} textAnchor="middle">{r.backward} back</text>
      </g>;
    })}
  </svg>;
}

function EmptyChart() {
  const W = useNarrow() ? 340 : 560, H = 172, base = 160;
  return <>
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="No saved readings in this browser.">
      {[0, 1, 2, 3].map(k => <line key={k} className="grid" x1="0" x2={W} y1={base - k * 40 + 0.5} y2={base - k * 40 + 0.5} />)}
      <line className="axis" x1="0" y1={base + 0.5} x2={W} y2={base + 0.5} />
      <rect className="ghost-bar" x={W / 2 - 28} y={base - 96} width="56" height="96" rx="5" />
    </svg>
    <p className="chart-empty">Read a few lines on the sheet, then save the reading. Each saved reading adds a bar, so distances can be compared side by side.</p>
  </>;
}

export default function ReadingLog({ distance, pace, backward, restoreDistance, renderCopy, renderTabs, onTask, onCount }) {
  const [rows, setRows] = useState(load);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('');
  const [tab, setTab] = useState('saved');
  const [backupCode, setBackupCode] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const log = useRef(null);
  const code = rows.length ? `FM1.${btoa(JSON.stringify(rows))}` : '';
  const current = { cm: distance, pace, backward };
  useEffect(() => { onCount?.(rows.length); }, [rows.length, onCount]);

  function save(next, message) {
    setRows(next);
    try {
      if (next.length) localStorage.setItem(storeKey, JSON.stringify(next));
      else localStorage.removeItem(storeKey);
      setStatus(message);
    } catch { setStatus(`${message} Browser storage is unavailable, so this change lasts only for this visit.`); }
  }

  async function cloud(message, perform, task) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setStatus(message);
    onTask?.({ id: 'backup', status: 'running', label: task });
    try { await perform(); onTask?.({ id: 'backup', status: 'done', label: 'Supabase confirmed', detail: task === 'Encrypting the backup' ? 'backup saved' : 'log restored' }); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'The Supabase request failed. Your browser’s log has not changed.'); onTask?.({ id: 'backup', status: 'error', label: 'Supabase did not answer', detail: 'log unchanged' }); }
    finally { busy.current = false; setPending(false); }
  }

  function createBackup() {
    if (!valid(rows)) return;
    void cloud('We’re saving an encrypted copy to Supabase.', async () => {
      const result = await backUpRows(clean(rows));
      setBackupCode(result);
      setStatus('Supabase confirmed the backup. Copy the encrypted recovery code to restore this copy on another device.');
    }, 'Encrypting the backup');
  }

  function applyRecovery(restored, source) {
    const focusWasInForm = log.current?.querySelector('form')?.contains(document.activeElement);
    save(clean(restored), `We restored ${restored.length} ${restored.length === 1 ? 'measurement' : 'measurements'} ${source} and set the manual viewing distance to ${restored[0].cm} cm.`);
    restoreDistance(restored[0].cm);
    setInput('');
    setTab('saved');
    if (focusWasInForm) requestAnimationFrame(() => log.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus());
  }

  function recover(event) {
    event.preventDefault();
    if (busy.current) return;
    const value = input.trim();
    if (value.startsWith('FM2.')) {
      void cloud('We’re retrieving the encrypted copy from Supabase.', async () => {
        const restored = await fetchRows(value);
        if (!valid(restored)) throw new Error('The backup didn’t contain a readable log. Your browser’s log has not changed.');
        applyRecovery(restored, 'from Supabase');
      }, 'Fetching the backup');
      return;
    }
    let restored;
    try {
      if (!value.startsWith('FM1.') || value.length > 2500) throw new Error();
      restored = JSON.parse(atob(value.slice(4)));
      if (!valid(restored)) throw new Error();
    } catch {
      setStatus('We couldn’t read that recovery code. Check that you copied the whole code.');
      return;
    }
    applyRecovery(restored, 'from your offline code');
  }

  const canSave = !pending && valid([current]);
  const items = [
    { value: 'saved', label: <><ListChecks className="i" aria-hidden="true" />{`Saved readings${rows.length ? ` (${rows.length})` : ''}`}</>, content: <div className="log-body">
      <div className="chart-card">
        <div className="card-head"><span className="tile"><ChartColumn className="i" aria-hidden="true" /></span><h3>Pace by reading</h3><span className="chip">words a minute</span></div>
        {rows.length ? <PaceChart rows={rows} /> : <EmptyChart />}
      </div>
      <div className="log-side">
        <div className="row" style={{ marginTop: 0 }}>
          <button type="button" className="btn btn-primary" onClick={() => { if (!busy.current) save([current, ...rows].slice(0, limit), 'We saved this measurement.'); }} disabled={!canSave}><Save className="i" aria-hidden="true" />Save this reading</button>
          <span className="muted">{pace === null ? 'Move down a few lines first: pace needs a forward move.' : !validDistance(distance) ? 'Start reading at a distance between 30 and 100 cm.' : `${pace} words a minute at ${distance} cm, ${backward} back.`}</span>
        </div>
        {!!rows.length && <table className="log-table">
          <caption><History className="i" aria-hidden="true" />Newest first</caption>
          <thead><tr><th scope="col">Distance</th><th scope="col">Words/min</th><th scope="col">Back</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}><td>{row.cm} cm</td><td>{row.pace}</td><td>{row.backward}</td></tr>)}</tbody>
        </table>}
        <div className="hold-wrap">
          <Part id="pk3-kokonut-hold-button">
            <HoldButton variant="page" holdDuration={1100} disabled={pending || !rows.length} holdingLabel="Keep holding to clear" completeLabel="Log cleared" onHoldComplete={() => { if (!busy.current) save([], 'We cleared the saved log from this browser. Any backup copies are unchanged.'); }}>Hold to clear this browser’s log</HoldButton>
          </Part>
        </div>
      </div>
    </div> },
    { value: 'recovery', label: <><DatabaseBackup className="i" aria-hidden="true" />Backup and restore</>, content: <div className="backup-grid">
      <div className="backup-col">
        <h3><span className="tile tile-sm"><KeyRound className="i" aria-hidden="true" /></span>Offline recovery code</h3>
        {rows.length ? <>
          <p className="muted" id="log-code-help">Restores your measurements without a connection. It is not encrypted.</p>
          <div className="field"><label htmlFor="log-code" className="sr-only">Offline recovery code</label><textarea id="log-code" aria-describedby="log-code-help" rows={3} readOnly value={code} onFocus={event => event.currentTarget.select()} /></div>
          <div className="row" style={{ marginTop: 0 }}>{renderCopy(code, 'log-code')}</div>
        </> : <p className="muted">Save a reading first, or restore a log from a code you already have.</p>}
      </div>
      <div className="backup-col">
        <h3><span className="tile tile-sm"><CloudUpload className="i" aria-hidden="true" /></span>Encrypted backup with Supabase</h3>
        <p className="muted" id="log-cloud-help">Your saved distances and measurements are encrypted in this browser before they reach Supabase. The passage, camera data and the key stay here. Anyone with the code can restore that copy.</p>
        <div className="row" style={{ marginTop: 0 }}><button type="button" className="btn btn-dark" aria-describedby="log-cloud-help" disabled={pending || !rows.length} onClick={createBackup}><CloudUpload className="i" aria-hidden="true" />Back up to Supabase</button></div>
        {backupCode && <>
          <div className="field"><label htmlFor="log-cloud-code">Recovery code for your last Supabase backup</label><textarea id="log-cloud-code" rows={2} readOnly value={backupCode} onFocus={event => event.currentTarget.select()} /></div>
          <div className="row" style={{ marginTop: 0 }}>{renderCopy(backupCode, 'log-cloud-code')}</div>
        </>}
      </div>
      <form onSubmit={recover} className="field backup-col">
        <h3><span className="tile tile-sm"><Undo2 className="i" aria-hidden="true" /></span>Restore a log</h3>
        <label htmlFor="log-restore" className="sr-only">Paste a recovery code</label>
        <p className="muted" id="log-restore-help">Paste an offline code (FM1) or an encrypted backup code (FM2). Either replaces this browser’s log and sets the dial from the newest entry.</p>
        <textarea id="log-restore" aria-describedby="log-restore-help" rows={3} value={input} readOnly={pending} maxLength={2500} onChange={event => setInput(event.currentTarget.value)} placeholder="FM1. or FM2." />
        <div className="row" style={{ marginTop: 4 }}><button type="submit" className="btn" disabled={pending || !input.trim()}><Undo2 className="i" aria-hidden="true" />Restore log</button></div>
      </form>
    </div> }
  ];

  return <section ref={log} className="section" id="sessions" aria-labelledby="log-title">
    <SectionHead icon={ChartColumn} eyebrow="Sessions" title="Compare reading sessions" id="log-title"
      lede="A reading starts at your first move to the next line. We keep the distance it started at, the pace and the backward moves, and save them in this browser only when you choose to." />
    <div className="card log-card">
      {renderTabs({ items, value: tab, onValueChange: setTab })}
      <p className="log-status" role="status">{status}</p>
    </div>
  </section>;
}
