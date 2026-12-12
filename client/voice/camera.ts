// client/voice/camera.ts — one camera helper for Blindfold (note reading), Sign Speak (hands) and Head Control (face).
// On a laptop this is the built-in webcam (the front camera on a phone). A browser opens a camera only on a secure page
// (localhost or https) and asks the owner once; every failure becomes one plain line. Frames stay in the browser,
// except the single photo Blindfold sends to read a note (never stored).
import { tx } from '@zubaan/shared';

export type CameraFacing = 'user' | 'environment';
export interface CameraResult { stream: MediaStream | null; problem: string | null; code: string | null }

export function cameraProblem(code: string): string {
  switch (code) {
    case 'INSECURE': return tx('Camera sirf localhost ya https par khulta hai.');
    case 'UNSUPPORTED': return tx('Is browser mein camera nahi hai. Chrome ya Edge mein kholiye.');
    case 'NotAllowedError': case 'SecurityError': return tx('Camera ki ijaazat nahi mili. Address bar ke camera icon se ijaazat dijiye.');
    case 'NotFoundError': case 'OverconstrainedError': return tx('Koi camera nahi mila. Laptop ka camera ya USB camera lagaiye.');
    case 'NotReadableError': case 'AbortError': return tx('Camera kisi aur app mein chal raha hai. Use band karke phir try kijiye.');
    default: return tx('Camera nahi khula. Phir try kijiye.');
  }
}

/** Opens the camera: 'user' is the laptop webcam / front camera; falls back to any camera when that one is missing. */
export async function openCamera(facing: CameraFacing = 'user', width = 640): Promise<CameraResult> {
  if (typeof window !== 'undefined' && !window.isSecureContext) return { stream: null, problem: cameraProblem('INSECURE'), code: 'INSECURE' };
  if (!navigator.mediaDevices?.getUserMedia) return { stream: null, problem: cameraProblem('UNSUPPORTED'), code: 'UNSUPPORTED' };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: width }, height: { ideal: Math.round(width * 0.75) } }, audio: false });
    return { stream, problem: null, code: null };
  } catch (e: any) {
    const code = String(e?.name || 'Error');
    if (code === 'OverconstrainedError') {
      try { const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); return { stream, problem: null, code: null }; } catch { /* below */ }
    }
    return { stream: null, problem: cameraProblem(code), code };
  }
}

export function stopCamera(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => { try { t.stop(); } catch { /* */ } });
}

/** Attach a stream to a <video> and wait until it has a frame (max 4 s). */
export async function attachVideo(video: HTMLVideoElement, stream: MediaStream): Promise<boolean> {
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  try { await video.play(); } catch { /* autoplay is allowed for a muted camera; a failure shows as no frames */ }
  for (let i = 0; i < 40 && video.readyState < 2; i++) await new Promise((r) => setTimeout(r, 100));
  return video.readyState >= 2;
}

/** One frame as a JPEG (base64, no data: prefix), longest side capped. */
export function grabJpeg(video: HTMLVideoElement, maxSide = 1024, quality = 0.85): { b64: string; mime: 'image/jpeg' } | null {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) return null;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d'); if (!g) return null;
  g.drawImage(video, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', quality);
  return { b64: url.slice(url.indexOf(',') + 1), mime: 'image/jpeg' };
}
