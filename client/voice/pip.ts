// Document Picture-in-Picture Floating Pill per Spec section 15
import type { SessionState } from '@zubaan/shared';

let pipWindow: Window | null = null;

export async function openFloatingPill(
  sessionState: SessionState,
  transcript: string,
  onStop: () => void
) {
  if (!('documentPictureInPicture' in window)) {
    return false;
  }

  try {
    if (pipWindow && !pipWindow.closed) {
      updatePillContent(sessionState, transcript);
      return true;
    }

    pipWindow = await (window as any).documentPictureInPicture.requestWindow({
      width: 320,
      height: 110,
    });

    if (pipWindow) {
      pipWindow.document.body.style.margin = '0';
      pipWindow.document.body.style.background = '#1a1a2e';
      pipWindow.document.body.style.color = '#e8e8e8';
      pipWindow.document.body.style.fontFamily = 'sans-serif';
      pipWindow.document.body.style.overflow = 'hidden';

      pipWindow.document.body.innerHTML = `
        <div style="padding: 10px; display: flex; flex-direction: column; height: 100%; justify-content: space-between;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 11px; font-weight: bold; color: #e94560;">ZUBAAN PILL</span>
            <span id="pill-state" style="font-size: 10px; padding: 2px 6px; border-radius: 4px; background: #0f3460;">${sessionState}</span>
          </div>
          <p id="pill-text" style="font-size: 12px; margin: 4px 0; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${
            transcript || 'Listening...'
          }</p>
          <button id="pill-stop" style="background: #e74c3c; color: white; border: none; padding: 4px; border-radius: 4px; font-size: 10px; cursor: pointer;">
            Stop Listening
          </button>
        </div>
      `;

      pipWindow.document.getElementById('pill-stop')?.addEventListener('click', () => {
        onStop();
        pipWindow?.close();
      });
    }
    return true;
  } catch (err) {
    console.warn('Document PiP request failed:', err);
    return false;
  }
}

export function updatePillContent(sessionState: SessionState, transcript: string) {
  if (pipWindow && !pipWindow.closed) {
    const stateEl = pipWindow.document.getElementById('pill-state');
    const textEl = pipWindow.document.getElementById('pill-text');
    if (stateEl) stateEl.innerText = sessionState;
    if (textEl && transcript) textEl.innerText = transcript;
  }
}
