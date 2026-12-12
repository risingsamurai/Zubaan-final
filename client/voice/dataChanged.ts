// client/voice/dataChanged.ts — one live-update signal for every module.
// App owns the single /api/stream connection and re-emits its "data.changed" events here,
// so modules refresh without each opening their own stream (browsers cap connections per host).
import { useEffect } from 'react';

export const DATA_CHANGED_EVENT = 'zubaan:data-changed';

export function emitDataChanged(reason?: string) {
  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: reason }));
}

/** Calls `refresh` whenever the server reports a data change. */
export function useDataChanged(refresh: () => void) {
  useEffect(() => {
    const handler = () => refresh();
    window.addEventListener(DATA_CHANGED_EVENT, handler);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, handler);
  }, [refresh]);
}
