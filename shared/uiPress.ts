// shared/uiPress.ts — Which Action Registry controls the AI brain may press.
// Derived from the registry (one source of truth); never hand-copied.
// Safety: anything that confirms, writes, changes links/config, or belongs to
// the customer guest page is excluded here AND re-checked in validatePlan.

import type { VoiceAction } from './actionRegistry.js';
import { getAllGlobalActions } from './globalActions.js';
import { SCREEN_ACTIONS } from './screenActions.js';

// Ids the brain must never press, even when the registry marks them non-consequential.
const DENY = [
  /^confirm\./,            // "haan"/"nahi" belong to the owner fast path only
  /^guest\./,              // customer link page is not the owner's screen
  /^debug\./,
  /regenerate-link/,       // invalidates the customer's existing link
  /export/,                // writes files
  /input/,                 // focusing a text box does nothing by voice
  /set-base-url|change-provider|brain-mode|^global\.brain-(ai|classic|auto)$/, // config changes go through their own tools
  /clarification-option|pick-suggestion|^global\.mic$|^global\.stop$/,
];

export function isPressableAction(a: VoiceAction): boolean {
  if (a.consequential) return false;
  if (!a.dataVoiceId) return false;
  return !DENY.some((re) => re.test(a.id));
}

let cached: VoiceAction[] | null = null;

/** Controls the AI brain may press, in registry order. */
export function getPressableActions(): VoiceAction[] {
  if (!cached) {
    cached = [...getAllGlobalActions(), ...SCREEN_ACTIONS].filter(isPressableAction);
  }
  return cached;
}

export function isPressableControl(id: unknown): boolean {
  return typeof id === 'string' && getPressableActions().some((a) => a.id === id);
}
