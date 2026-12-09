/* camkit-landmarks.mjs: face, hand and body landmarks from Google MediaPipe Tasks Vision, run in the browser.
 *
 * Everything is bundled in the site under vendor/mediapipe (Google MediaPipe Tasks Vision, Apache-2.0): the
 * library, the WebAssembly runtime and three model files. Nothing is fetched from the network.
 *
 *   import { loadLandmarks } from './camkit-landmarks.mjs';
 *   const face = await loadLandmarks('face');          // 'face' (478 points) | 'hand' (21 per hand) | 'pose' (33)
 *   // inside a requestAnimationFrame loop or a timer, with a playing <video>:
 *   const r = face.detect(video);                      // synchronous, about 80 to 200 ms on a CPU-only laptop
 *   // r = { found: bool, points: [[{x,y,z}...] per face/hand/body], ms, raw }
 *   // x and y are 0..1 across the frame (x grows to the right of the IMAGE; mirror it yourself if you mirror the video)
 *
 * Useful indices. face: 1 nose tip, 152 chin, 10 forehead top, 33 and 263 outer eye corners, 468 and 473 iris
 * centres, 13 and 14 inner lips. hand: 0 wrist, 4 thumb tip, 8 index tip, 12 middle tip, 16 ring tip, 20 little tip.
 * pose: 0 nose, 11 and 12 shoulders, 13 and 14 elbows, 15 and 16 wrists, 23 and 24 hips, 25 and 26 knees.
 *
 * The page must be served over http(s) (GitHub Pages is fine); a page opened straight from disk cannot load the model.
 */
const BASE = new URL('./vendor/mediapipe/', import.meta.url).href;
const MODELS = {
  face: ['FaceLandmarker', 'face_landmarker.task', { numFaces: 1 }, 'faceLandmarks'],
  hand: ['HandLandmarker', 'hand_landmarker.task', { numHands: 2 }, 'landmarks'],
  pose: ['PoseLandmarker', 'pose_landmarker_lite.task', { numPoses: 1 }, 'landmarks'],
};
let visionPromise = null;

function vision() {
  if (!visionPromise) {
    visionPromise = import(BASE + 'vision_bundle.mjs').then(async (v) => {
      const fileset = await v.FilesetResolver.forVisionTasks(BASE + 'wasm');
      return { v, fileset };
    });
  }
  return visionPromise;
}

export async function loadLandmarks(kind, options) {
  const spec = MODELS[kind];
  if (!spec) throw new Error('unknown landmark kind: ' + kind);
  const { v, fileset } = await vision();
  const model = await v[spec[0]].createFromOptions(fileset, Object.assign({
    baseOptions: { modelAssetPath: BASE + 'models/' + spec[1], delegate: 'CPU' },
    runningMode: 'VIDEO',
  }, spec[2], options || {}));
  let lastT = 0;
  return {
    kind,
    detect(video) {
      if (!video || video.readyState < 2 || !video.videoWidth) return { found: false, points: [], ms: 0, raw: null };
      let t = performance.now();
      if (t <= lastT) t = lastT + 1;                 // the model needs strictly increasing timestamps
      lastT = t;
      const t0 = performance.now();
      let raw = null;
      try { raw = model.detectForVideo(video, t); } catch (e) { return { found: false, points: [], ms: 0, raw: null, error: String(e) }; }
      const points = (raw && raw[spec[3]]) || [];
      return { found: points.length > 0, points, ms: Math.round(performance.now() - t0), raw };
    },
    close() { try { model.close(); } catch (e) {} },
  };
}

export const landmarkKinds = Object.keys(MODELS);
