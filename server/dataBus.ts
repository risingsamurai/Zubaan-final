// server/dataBus.ts — in-process listeners for data changes. routes/api.ts broadcastDataChange()
// sends SSE to browsers and then calls these, so modules can react (e.g. a confirmed order from a
// shop request reduces stock) without touching the confirmation code itself.
type Listener = (reason: string) => void;
const listeners = new Set<Listener>();
let broadcaster: ((reason: string) => void) | null = null;

export function onDataChange(fn: Listener): () => void { listeners.add(fn); return () => listeners.delete(fn); }
export function emitDataChange(reason: string) { for (const fn of listeners) { try { fn(reason); } catch { /* a listener never breaks a write */ } } }
export function setBroadcaster(fn: (reason: string) => void) { broadcaster = fn; }
/** Tell browsers (SSE) and listeners that data changed. */
export function broadcast(reason: string) { if (broadcaster) broadcaster(reason); else emitDataChange(reason); }
