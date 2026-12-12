// client/ui/topBar.ts — the top bars (TopNav + typed command row) can fold into a 28 px strip.
// One switch for the chevron, Ctrl+Shift+H and voice ("hide the top bar" / "show the top bar"); remembered across reloads.
import { useEffect, useState } from 'react';

const KEY = 'zubaan.topbarHidden';
export const TOPBAR_EVENT = 'zubaan:topbar';
export const TOPBAR_FULL_PX = 64;
export const TOPBAR_STRIP_PX = 28;

function read(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

function apply(hidden: boolean) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.topbar = hidden ? 'hidden' : 'shown';
  // fixed layers below the bar (Command Center, banners, badges) sit at var(--z-top)
  root.style.setProperty('--z-top', `${hidden ? TOPBAR_STRIP_PX : TOPBAR_FULL_PX}px`);
}

export function isTopbarHidden(): boolean { return read(); }

export function setTopbarHidden(hidden: boolean) {
  try { localStorage.setItem(KEY, hidden ? '1' : '0'); } catch { /* private mode: this visit only */ }
  apply(hidden);
  window.dispatchEvent(new CustomEvent(TOPBAR_EVENT, { detail: { hidden } }));
}

/** Action Registry ids handled here rather than by clicking a button (the other state's button is not drawn). */
export const TOPBAR_ACTIONS: Record<string, boolean> = { 'global.topbar-hide': true, 'global.topbar-show': false };

// Ctrl+Shift+H anywhere (also while typing: the browser has no use for it). Installed once, however many components
// read the state (App and the Command Center both do), so one press is one toggle.
let keyInstalled = false;
function installKey() {
  if (keyInstalled || typeof window === 'undefined') return;
  keyInstalled = true;
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && (e.key === 'H' || e.key === 'h') && !e.repeat) {
      e.preventDefault();
      setTopbarHidden(!read());
    }
  });
}

export function useTopbarHidden(): boolean {
  const [hidden, setHidden] = useState(read);
  useEffect(() => {
    apply(read());
    installKey();
    const on = (e: Event) => setHidden(Boolean((e as CustomEvent).detail?.hidden));
    window.addEventListener(TOPBAR_EVENT, on);
    return () => window.removeEventListener(TOPBAR_EVENT, on);
  }, []);
  return hidden;
}
