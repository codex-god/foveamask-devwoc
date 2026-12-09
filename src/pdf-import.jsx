import React, { useEffect, useRef, useState } from 'react';
import { BookOpenCheck, FileUp } from 'lucide-react';
import { Part } from './part.jsx';
import { extractPdf } from './pdf-text.js';
import { FileUpload } from './parts/awm-ac-file-upload/components/ui/file-upload';

export const OPEN_PDF = 'foveamask:open-pdf';

// Opens a course PDF on this device: the text layer is read in the browser (src/pdf-text.js), previewed, and only
// replaces the passage when the reader says so. The "Open a PDF" button in the top bar opens the same field.
export default function PdfImport({ onImport, onTask }) {
  const request = useRef(0);
  const root = useRef(null);
  const fromBar = useRef(false);
  const [state, setState] = useState({ phase: 'idle' });
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    if (state.phase === 'reading') onTask?.({ id: 'pdf', status: 'running', label: `Reading ${state.name}` });
    else if (state.phase === 'ready') onTask?.({ id: 'pdf', status: 'done', label: `Text found on ${state.pages} ${state.pages === 1 ? 'page' : 'pages'}`, detail: state.name });
    else if (state.phase === 'error') onTask?.({ id: 'pdf', status: 'error', label: 'PDF not read', detail: 'see Your text' });
    else if (state.phase === 'applied') onTask?.({ id: 'pdf', status: 'done', label: 'Reading the PDF text', detail: state.name });
  }, [state, onTask]);

  // The top bar asks for the file field; the click stays inside the reader's own gesture, so the picker opens.
  useEffect(() => {
    const open = () => {
      const input = root.current?.querySelector('input[type="file"]');
      if (!input) return;
      fromBar.current = true;
      input.click();
    };
    window.addEventListener(OPEN_PDF, open);
    return () => window.removeEventListener(OPEN_PDF, open);
  }, []);

  // A PDF chosen from the top bar is shown where its preview and the "Read this text" button are.
  useEffect(() => {
    if (fromBar.current && (state.phase === 'ready' || state.phase === 'error')) {
      fromBar.current = false;
      root.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    }
  }, [state.phase]);

  async function open(files) {
    const id = ++request.current;
    if (files.length !== 1) { setState({ phase: 'error', message: 'Choose one PDF at a time.' }); return; }
    const file = files[0];
    setPicked({ name: file.name, size: file.size, note: 'reading' });
    setState({ phase: 'reading', name: file.name });
    try {
      const output = await extractPdf(file);
      if (id !== request.current) return;
      setPicked({ name: file.name, size: file.size, note: `${output.pages} ${output.pages === 1 ? 'page' : 'pages'} of text` });
      setState({ phase: 'ready', name: file.name, id, ...output });
    } catch (error) {
      if (id !== request.current) return;
      setPicked({ name: file.name, size: file.size, note: 'not read' });
      setState({ phase: 'error', message: /^(Choose|This PDF|We found|We could)/.test(error?.message) ? error.message : 'We couldn’t read this PDF. Try another file or paste its text.' });
    }
  }

  let status = '';
  if (state.phase === 'reading') status = `Reading ${state.name} on this device.`;
  if (state.phase === 'error') status = state.message;
  if (state.phase === 'applied') status = `Loaded ${state.name}. Reading starts at the first line.`;
  if (state.phase === 'ready') status = `Found text on ${state.pages} ${state.pages === 1 ? 'page' : 'pages'} in ${state.name}.` + (state.unreadable ? ` We couldn’t extract text from ${state.unreadable} ${state.unreadable === 1 ? 'page' : 'pages'}.` : '') + (state.hasUnmappedText ? ' Some characters could not be decoded.' : '');

  return <div className="pdf-import" ref={root}>
    <div className="card-head">
      <span className="tile"><FileUp className="i" aria-hidden="true" /></span>
      <h3>Open a course PDF</h3>
      <span className="chip">On this device</span>
    </div>
    <Part id="awm-ac-file-upload">
      <FileUpload onChange={open} accept="application/pdf,.pdf" picked={picked} title="Click or drop a PDF" hint="Its text is read in this browser and nothing is uploaded. Scanned pages need an OCR copy." />
    </Part>
    <p className="pdf-status" role="status" data-phase={state.phase}>{status}</p>
    {state.phase === 'ready' && <>
      <details className="pdf-preview" open>
        <summary>Preview of the extracted text</summary>
        <p>{state.text.slice(0, 900)}{state.text.length > 900 ? '…' : ''}</p>
      </details>
      <div className="row">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { onImport(state.text, state.name); setState({ phase: 'applied', name: state.name }); }}><BookOpenCheck className="i" aria-hidden="true" />Read this text</button>
        <span className="muted">Replaces the passage and starts at line 1.</span>
      </div>
    </>}
  </div>;
}
