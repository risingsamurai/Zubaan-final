// client/voice/voiceControl.ts — Press Action Registry controls and name screens for spoken acks.
import { TOPBAR_ACTIONS, setTopbarHidden } from '../ui/topBar.js';
import { MODULE_REGISTRY, actionRegistry, isPressableAction, type VoiceAction } from '@zubaan/shared';
import { ghostTo, ghostRelease } from '../ui/ghostCursor.js';

/** Spoken / legacy screen names -> real screen ids. */
const SCREEN_ALIASES: Record<string, string> = {
  promises: 'promise-ledger',
  ledger: 'promise-ledger',
  'promise ledger': 'promise-ledger',
  dependencies: 'chainmind',
  'chain-mind': 'chainmind',
  'future-sight': 'futuresight',
  dispute: 'dispute-twin',
  disputes: 'dispute-twin',
  service: 'service-dna',
  hisaab: 'daily-hisaab',
  'baatcheet': 'baatchet',
  slips: 'baatchet',
  diagnostics: 'voice-test',
};

const KNOWN_SCREENS = new Set(MODULE_REGISTRY.map((m) => m.id));

export function normalizeScreen(raw: unknown): string | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (KNOWN_SCREENS.has(s)) return s;
  return SCREEN_ALIASES[s] || null;
}

export function screenLabel(screen: string, lang: string): string {
  if (screen === 'commitment-detail') return lang.startsWith('en') ? 'Order' : 'Order';
  const m = MODULE_REGISTRY.find((x) => x.id === screen);
  if (!m) return screen;
  // Module names are product names; keep them in English for every language
  return m.labels.en;
}

export function actionLabel(a: VoiceAction, lang: string): string {
  if (lang.startsWith('hi') && a.labels.hi) return a.labels.hi;
  if (lang.startsWith('kn') && a.labels.kn) return a.labels.kn;
  if (lang.startsWith('mr') && a.labels.mr) return a.labels.mr;
  return a.labels.en;
}

export function findControl(dataVoiceId: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll(`[data-voice="${dataVoiceId}"]`)) as HTMLElement[];
  // Prefer a visible, enabled element
  return (
    all.find((el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled) ||
    all[0] ||
    null
  );
}

export async function waitForControl(dataVoiceId: string, timeoutMs = 1500): Promise<HTMLElement | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = findControl(dataVoiceId);
    if (el) return el;
    await new Promise((r) => setTimeout(r, 60));
  }
  return null;
}

export function flashControl(el: HTMLElement) {
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch { /* ignore */ }
  const prev = el.style.filter;
  el.style.filter = 'invert(1)';
  el.style.transition = 'filter 150ms ease';
  setTimeout(() => {
    el.style.filter = prev;
  }, 600);
}

/**
 * Press a control. Only for non-consequential controls: writes always go
 * through proposals and the owner's "haan", never through a voice click.
 * Returns false if the control is not pressable or not on screen.
 */
export async function pressControl(actionId: string, timeoutMs = 1500): Promise<boolean> {
  // the top bar: hide/show is a state, not a click (only one of its two buttons is drawn at a time)
  if (actionId in TOPBAR_ACTIONS) { setTopbarHidden(TOPBAR_ACTIONS[actionId]); return true; }
  const action = actionRegistry.getById(actionId);
  if (!action || !action.dataVoiceId || !isPressableAction(action)) return false;
  const el = await waitForControl(action.dataVoiceId, timeoutMs);
  if (!el) return false;
  // a control in the folded top bar is pressed without the ghost glide (it has no box on screen)
  const shown = el.getClientRects().length > 0;
  // the ghost cursor glides to the real control first, then the press happens
  if (shown) { await ghostTo(el, action.labels.en); flashControl(el); }
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    el.focus();
    ghostRelease();
    return true;
  }
  el.click();
  ghostRelease();
  return true;
}

/** Press by data-voice id (used for tool aliases like ui_copy_link -> pl-copy-link). */
export async function pressByDataVoice(dataVoiceId: string, timeoutMs = 1500): Promise<boolean> {
  const action = actionRegistry.getAll().find((a) => a.dataVoiceId === dataVoiceId);
  return action ? pressControl(action.id, timeoutMs) : false;
}
