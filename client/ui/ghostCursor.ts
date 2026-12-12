// client/ui/ghostCursor.ts — the ghost cursor and spotlight: when Gemini acts on a page (open, scroll, press a row or
// a button), a cursor glides to the real element (at most 250 ms, eased), the rest of the page dims a little and the target
// glows; then the caller runs the real action; then the spotlight fades. Driven by the tool step that is running
// (callers await ghostTo before acting), never by a timer of its own. prefers-reduced-motion: no glide, an instant
// highlight. Plain DOM (works on every page, outside React).
const GLIDE_MS = 250;
const SCROLL_WAIT_MS = 150;

let cursor: HTMLDivElement | null = null;
let spot: HTMLDivElement | null = null;
let last = { x: -1, y: -1 };
let fadeTimer: ReturnType<typeof setTimeout> | null = null;

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function ensure() {
  if (typeof document === 'undefined') return;
  if (!cursor || !cursor.isConnected) {
    cursor = document.createElement('div');
    cursor.setAttribute('data-testid', 'ghost-cursor');
    cursor.setAttribute('aria-hidden', 'true');
    cursor.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;pointer-events:none;width:28px;height:28px;opacity:0;transition:opacity .2s;will-change:transform;';
    cursor.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#FF5D22" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cursor);
  }
  if (!spot || !spot.isConnected) {
    spot = document.createElement('div');
    spot.setAttribute('data-testid', 'ghost-spotlight');
    spot.setAttribute('aria-hidden', 'true');
    spot.style.cssText = 'position:fixed;z-index:9998;pointer-events:none;border-radius:12px;opacity:0;transition:opacity .25s;box-shadow:0 0 0 2px rgba(255,93,34,.9),0 0 24px 6px rgba(255,93,34,.45),0 0 0 200vmax rgba(0,0,0,.28);';
    document.body.appendChild(spot);
  }
}

function resolveEl(target: Element | string | null | undefined): HTMLElement | null {
  if (!target || typeof document === 'undefined') return null;
  if (typeof target !== 'string') return target as HTMLElement;
  // a voice id ("cut-print") or a CSS selector ('[data-testid="cut-buy"]')
  const sel = /^[[.#]/.test(target) ? target : `[data-voice="${target}"]`;
  let all: HTMLElement[] = [];
  try { all = Array.from(document.querySelectorAll(sel)) as HTMLElement[]; } catch { return null; }
  return all.find((e) => e.offsetParent !== null) || all[0] || null;
}

/** Glide the cursor to the element (scrolling it into view first), spotlight it. Resolves when it arrived. */
export async function ghostTo(target: Element | string | null | undefined, label = ''): Promise<boolean> {
  const el = resolveEl(target);
  if (!el) return false;
  ensure();
  if (!cursor || !spot) return false;
  if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
  const rm = reduced();
  // logged when it starts: the page it acted on (a Live step may change the page while the glide runs)
  const w = window as any;
  w.__zubaanGhost = [...(w.__zubaanGhost || []), { target: el.getAttribute('data-voice') || el.tagName.toLowerCase(), label, at: Date.now(), reduced: rm, page: document.documentElement.dataset.screen || location.pathname }].slice(-20);
  let r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
    el.scrollIntoView({ behavior: rm ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
    if (!rm) await wait(SCROLL_WAIT_MS);
    r = el.getBoundingClientRect();
  }
  const pad = 6;
  spot.style.left = `${r.left - pad}px`;
  spot.style.top = `${r.top - pad}px`;
  spot.style.width = `${r.width + pad * 2}px`;
  spot.style.height = `${r.height + pad * 2}px`;
  spot.style.opacity = '1';
  spot.setAttribute('data-on', '1');
  const tx = Math.round(r.left + Math.min(r.width / 2, 40));
  const ty = Math.round(r.top + r.height / 2);
  if (last.x < 0) last = { x: window.innerWidth - 80, y: window.innerHeight - 90 }; // starts near the robot
  cursor.style.transition = 'none';
  cursor.style.transform = `translate(${last.x}px, ${last.y}px)`;
  cursor.style.opacity = '1';
  void cursor.offsetWidth; // apply the start position before the glide
  if (!rm) {
    cursor.style.transition = `transform ${GLIDE_MS}ms cubic-bezier(.2,.8,.2,1), opacity .2s`;
    cursor.style.transform = `translate(${tx}px, ${ty}px)`;
    await wait(GLIDE_MS);
  } else {
    cursor.style.transform = `translate(${tx}px, ${ty}px)`;
  }
  last = { x: tx, y: ty };
  window.dispatchEvent(new CustomEvent('zubaan:ghost', { detail: { target: el.getAttribute('data-voice'), label } }));
  return true;
}

/** Start the glide and return at once (true when the element exists): for Live tool calls the real action runs
 *  immediately and the cursor is visual only, so it never delays the tool response. */
export function ghostFire(target: Element | string | null | undefined, label = ''): boolean {
  const el = resolveEl(target);
  if (!el) return false;
  // the caller's ghostRelease may already have run; if this glide cleared it, fade shortly after it arrives
  void ghostTo(el, label).then(() => { if (!fadeTimer) ghostRelease(); });
  return true;
}

/** After the real action ran: fade the spotlight (and the cursor) a moment later. */
export function ghostRelease(delayMs = 600) {
  if (fadeTimer) clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    if (spot) { spot.style.opacity = '0'; spot.setAttribute('data-on', '0'); }
    if (cursor) cursor.style.opacity = '0';
    fadeTimer = null;
  }, delayMs);
}

/** The screen that just opened: its own root ([data-voice="<screen>-screen"]), else the first thing drawn in the
 *  screen host (its first visible heading). */
export function screenRoot(screen: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const own = document.querySelector(`[data-voice="${screen}-screen"]`) as HTMLElement | null;
  if (own) return own;
  const host = document.querySelector('[data-screen-host]') as HTMLElement | null;
  if (!host) return null;
  const h = Array.from(host.querySelectorAll('h1, h2, h3')).find((e) => (e as HTMLElement).offsetParent !== null) as HTMLElement | undefined;
  return h || (host.firstElementChild as HTMLElement | null);
}

/** The visible row of a list whose text names this customer (Promise Ledger rows). */
export function rowFor(name: string, dataVoice = 'pl-row'): HTMLElement | null {
  if (!name || typeof document === 'undefined') return null;
  const n = name.toLowerCase();
  return (Array.from(document.querySelectorAll(`[data-voice="${dataVoice}"]`)) as HTMLElement[]).find((e) => (e.innerText || '').toLowerCase().includes(n)) || null;
}
