// client/voice/vision.ts — on-device hand and face tracking (MediaPipe Tasks Vision), loaded only when Sign Speak or
// Head Control is turned on. The runtime is served by the app (/mediapipe-wasm/) and the models from /models/, so it
// works on a local network with no CDN. Every frame is processed in the browser; nothing is uploaded.
import type { HandLandmarker, FaceLandmarker } from '@mediapipe/tasks-vision';

const WASM = '/mediapipe-wasm';
let filesetP: Promise<any> | null = null;
let handP: Promise<HandLandmarker> | null = null;
let faceP: Promise<FaceLandmarker> | null = null;

async function fileset() {
  if (!filesetP) {
    filesetP = (async () => {
      const { FilesetResolver } = await import('@mediapipe/tasks-vision');
      return FilesetResolver.forVisionTasks(WASM);
    })();
    filesetP.catch(() => { filesetP = null; });
  }
  return filesetP;
}

async function withGpuFallback<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try { return await make('GPU'); } catch { return make('CPU'); }
}

/** Two hands, video mode. */
export function loadHands(): Promise<HandLandmarker> {
  if (!handP) {
    handP = (async () => {
      const { HandLandmarker } = await import('@mediapipe/tasks-vision');
      const fs = await fileset();
      return withGpuFallback((delegate) => HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate },
        runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5,
      }));
    })();
    handP.catch(() => { handP = null; });
  }
  return handP;
}

/** One face with blendshapes (blink, smile), video mode. */
export function loadFace(): Promise<FaceLandmarker> {
  if (!faceP) {
    faceP = (async () => {
      const { FaceLandmarker } = await import('@mediapipe/tasks-vision');
      const fs = await fileset();
      return withGpuFallback((delegate) => FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate },
        runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, minFaceDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
      }));
    })();
    faceP.catch(() => { faceP = null; });
  }
  return faceP;
}

/** blendshape score by name (0 when missing) */
export function blend(cats: Array<{ categoryName: string; score: number }> | undefined, ...names: string[]): number {
  if (!cats) return 0;
  let s = 0; let n = 0;
  for (const name of names) { const c = cats.find((x) => x.categoryName === name); if (c) { s += c.score; n++; } }
  return n ? s / n : 0;
}

/** A frame loop that stops itself when `alive()` turns false; ~fps frames a second at most. */
export function frameLoop(step: (tMs: number) => void, alive: () => boolean, fps = 24) {
  let last = 0;
  const tick = (t: number) => {
    if (!alive()) return;
    if (t - last >= 1000 / fps) { last = t; try { step(t); } catch { /* one bad frame is skipped */ } }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
