import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Lock, X } from 'lucide-react';
import { Part } from './part.jsx';
import { IrisShutterButton } from './parts/awa-vitrine-iris-shutter-button/author/src/registry/buttons/iris-shutter-button/IrisShutterButton';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function geometry(points, video) {
  const aspect = video.videoWidth / video.videoHeight;
  const a = points[468], b = points[473], nose = points[1];
  if (!a || !b || !nose || !Number.isFinite(aspect)) return null;
  const dx = (b.x - a.x) * aspect, dy = b.y - a.y;
  const width = Math.hypot(dx, dy);
  if (width < 0.025 || width > 0.65) return null;
  const nx = (nose.x - (a.x + b.x) / 2) * aspect;
  const ny = nose.y - (a.y + b.y) / 2;
  return { width, pitch: Math.sign(dx) * (dx * ny - dy * nx) / (width * width) };
}

const IRIS = { off: 'idle', ended: 'idle', asking: 'loading', loading: 'loading', live: 'success', denied: 'error', unavailable: 'error', failed: 'error' };

// Camera distance fit. MediaPipe Face Landmarker runs on this device; the iris separation at a measured distance is
// the calibration, and later separations scale it. Nothing is sent or stored. The iris button shows the camera's
// state: closed and turning while it starts, open when it is tracking, half shut when it could not start.
export default function FaceControls({ distance, setEstimate, move, lockDistance, onStatus }) {
  const video = useRef(null), session = useRef(null), callbacks = useRef(null);
  const [phase, setPhase] = useState('off');
  const [face, setFace] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [tilt, setTilt] = useState(false);
  callbacks.current = { setEstimate, move, tilt };

  useEffect(() => { onStatus?.({ phase, face, calibrated }); }, [phase, face, calibrated, onStatus]);

  function release(s) {
    if (!s) return;
    clearTimeout(s.timer);
    s.stream?.getTracks().forEach(track => track.stop());
    s.model?.close();
    if (video.current?.srcObject === s.stream) video.current.srcObject = null;
  }

  function stop() {
    const s = session.current;
    session.current = null;
    release(s);
    setPhase('off');
    setFace(false);
    setCalibrated(false);
    setTilt(false);
    setEstimate(null);
  }

  useEffect(() => {
    const exit = () => { release(session.current); session.current = null; };
    window.addEventListener('pagehide', exit);
    return () => { window.removeEventListener('pagehide', exit); exit(); };
  }, []);

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) { setPhase('unavailable'); return; }
    const s = { reading: null, baseline: null, smoothed: null, armed: false, held: null, lastFrame: -1 };
    session.current = s;
    setPhase('asking');
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
      if (session.current !== s) { release(s); return; }
      setPhase('loading');
      const element = video.current;
      element.srcObject = s.stream;
      await element.play();
      if (session.current !== s) { release(s); return; }
      const entry = new URL('camkit-landmarks.mjs', document.baseURI).href;
      const { loadLandmarks } = await import(entry);
      if (session.current !== s) { release(s); return; }
      s.model = await loadLandmarks('face');
      if (session.current !== s) { release(s); return; }
      for (const track of s.stream.getVideoTracks()) track.addEventListener('ended', () => {
        if (session.current === s) { stop(); setPhase('ended'); }
      });
      setPhase('live');
      function detect() {
        if (session.current !== s) return;
        if (!document.hidden && element.readyState >= 2 && element.currentTime !== s.lastFrame) {
          s.lastFrame = element.currentTime;
          const result = s.model.detect(element);
          const reading = result.found ? geometry(result.points[0], element) : null;
          s.reading = reading;
          setFace(Boolean(reading));
          const controls = callbacks.current;
          if (reading && s.baseline) {
            const estimate = clamp(s.baseline.distance * s.baseline.width / reading.width, 30, 100);
            s.smoothed += (estimate - s.smoothed) * 0.25;
            controls.setEstimate(Math.round(s.smoothed));
            const delta = reading.pitch - s.baseline.pitch;
            if (Math.abs(delta) < 0.045) { s.armed = true; s.held = null; }
            else if (controls.tilt && s.armed && Math.abs(delta) > 0.12) {
              const now = performance.now(), direction = Math.sign(delta);
              if (!s.held || s.held.direction !== direction) s.held = { now, direction };
              else if (now - s.held.now >= 260) { controls.move(direction); s.armed = false; s.held = null; }
            } else s.held = null;
          } else { s.held = null; s.armed = false; }
        }
        s.timer = setTimeout(detect, document.hidden ? 500 : 125);
      }
      detect();
    } catch (error) {
      if (session.current !== s) { release(s); return; }
      stop();
      setPhase(error.name === 'NotAllowedError' ? 'denied' : error.name === 'NotFoundError' ? 'unavailable' : 'failed');
    }
  }

  function calibrate() {
    const s = session.current;
    if (!s?.reading) return;
    s.baseline = { ...s.reading, distance };
    s.smoothed = distance;
    s.held = null;
    s.armed = true;
    setEstimate(distance);
    setCalibrated(true);
  }

  const busy = phase === 'asking' || phase === 'loading';
  const live = phase === 'live';
  const messages = {
    off: 'Optional. It follows how far you sit; video stays on this device.',
    asking: 'Allow camera access in your browser to continue.',
    loading: 'Loading face tracking on this device.',
    denied: 'Camera access was blocked. The dial and the arrow keys still work.',
    unavailable: 'No camera was found. Set the distance with the dial.',
    failed: 'Face tracking could not start. Try again, or keep using the dial.',
    ended: 'The camera disconnected. Start it again or keep using the dial.'
  };
  const status = live
    ? (!face ? (calibrated ? 'Your face is out of view, so the last spacing holds.' : 'Face the camera so it can find your eyes.')
      : calibrated ? 'Tracking. Lean in or back and the spacing follows.' : `Face found. Sit at ${distance} cm as set on the dial, look straight ahead, then calibrate.`)
    : messages[phase];
  const errorLabel = phase === 'denied' ? 'Camera blocked' : phase === 'unavailable' ? 'No camera found' : 'Try again';

  return <div className="cam" data-phase={phase}>
    <div className="iris-row">
      <Part id="awa-vitrine-iris-shutter-button">
        <IrisShutterButton
          state={IRIS[phase]}
          onAction={async () => { if (live || busy) stop(); else await start(); }}
          labels={{ idle: 'Fit with camera', loading: phase === 'asking' ? 'Allow the camera' : 'Starting camera', success: 'Turn camera off', error: errorLabel }}
        />
      </Part>
      {busy && <button type="button" className="btn btn-ghost btn-sm" onClick={stop}><X className="i" aria-hidden="true" />Cancel</button>}
    </div>
    <p className="cam-note" role="status">{live && face ? <span className="dot dot-live" aria-hidden="true" /> : null}{status}</p>
    {live && <div className="cam-actions">
      <button type="button" className="btn btn-dark btn-sm" disabled={!face} onClick={calibrate}><Crosshair className="i" aria-hidden="true" />{calibrated ? 'Recalibrate' : `Calibrate at ${distance} cm`}</button>
      {calibrated && <button type="button" className="btn btn-sm" onClick={lockDistance}><Lock className="i" aria-hidden="true" />Keep this spacing</button>}
    </div>}
    {calibrated && <label className="check"><input type="checkbox" checked={tilt} onChange={event => { setTilt(event.target.checked); if (session.current) { session.current.held = null; session.current.armed = false; } }} /> Tilt your head to change lines</label>}
    <video ref={video} muted playsInline hidden aria-hidden="true" />
  </div>;
}
