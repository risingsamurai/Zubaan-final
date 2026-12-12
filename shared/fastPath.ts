// shared/fastPath.ts — Local control fast path (no LLM, no network, <300ms)

import { CONFIRM_YES_WORDS, CONFIRM_NO_WORDS } from './types.js';

export interface FastPathResult {
  handled: boolean;
  type?: 'confirm' | 'reject' | 'confirm_and_send' | 'stop' | 'undo' | 'scroll';
  scrollDirection?: 'up' | 'down' | 'top';
  replyText?: string;
  actionId?: string;
}

const FAST_REJECT_WORDS = [
  'nahi', 'no', 'cancel', 'radd karo', 'mat karo', 'nahi chahiye', 'galat hai',
  'नहीं', 'रद्द करो', 'गलत', 'ಬೇಡ',
];

// Multilingual fast-path patterns
const FAST_CONFIRM_SEND = [
  'haan bhejo', 'haan bhej do', 'confirm aur bhejo', 'bhej do', 'yes and send',
  'हाँ भेजो', 'हाँ भेज दो', 'ಕಳುಹಿಸು',
];

const FAST_STOP_WORDS = [
  'ruko', 'band karo', 'chup', 'stop', 'pause', 'session band karo',
  'बंद करो', 'थांबा', 'ನಿಲ್ಲಿ',
];

const FAST_UNDO_WORDS = [
  'undo', 'wapas karo', 'undo karo', 'वापस करो', 'अंडू',
];

const SCROLL_PATTERNS: Array<{ pattern: RegExp; direction: 'up' | 'down' | 'top'; caption: string }> = [
  { pattern: /\b(neeche|scroll down|नीचे|niche)\b/i, direction: 'down', caption: '↓ Neeche' },
  { pattern: /\b(upar|scroll up|ऊपर)\b/i, direction: 'up', caption: '↑ Upar' },
  { pattern: /\b(top par jao|sabse upar|scroll to top|top pe jao)\b/i, direction: 'top', caption: '⤒ Top' },
];

/**
 * Check if an utterance matches the local control fast-path.
 * Runs instantly without network or LLM.
 */
export function checkFastPath(text: string, pendingProposal?: any | null): FastPathResult {
  const norm = text.toLowerCase().trim();
  if (!norm) return { handled: false };

  // 1. Check Scroll Commands
  for (const sc of SCROLL_PATTERNS) {
    if (sc.pattern.test(norm)) {
      return {
        handled: true,
        type: 'scroll',
        scrollDirection: sc.direction,
        replyText: sc.caption,
        actionId: `global.scroll-${sc.direction}`,
      };
    }
  }

  // 2. Check Stop / Pause
  for (const word of FAST_STOP_WORDS) {
    if (norm === word || norm.startsWith(word)) {
      return {
        handled: true,
        type: 'stop',
        replyText: 'Band kar diya',
        actionId: 'global.stop',
      };
    }
  }

  // 3. Check Undo
  for (const word of FAST_UNDO_WORDS) {
    if (norm === word || norm.startsWith(word)) {
      return {
        handled: true,
        type: 'undo',
        replyText: 'Wapas kiya',
        actionId: 'global.undo',
      };
    }
  }

  // 4. Check Confirm / Reject when proposal is pending (or standalone affirmative/negative)
  if (pendingProposal) {
    // Confirm and send check
    for (const phrase of FAST_CONFIRM_SEND) {
      if (norm === phrase || norm.includes(phrase)) {
        return {
          handled: true,
          type: 'confirm_and_send',
          replyText: 'Confirm aur bhej diya',
          actionId: 'confirm.yes_and_send',
        };
      }
    }

    // Confirm yes check
    for (const yesWord of CONFIRM_YES_WORDS) {
      if (norm === yesWord || norm.startsWith(yesWord + ' ') || norm.endsWith(' ' + yesWord)) {
        return {
          handled: true,
          type: 'confirm',
          replyText: 'Ho gaya',
          actionId: 'confirm.yes',
        };
      }
    }

    // Confirm no check
    for (const noWord of FAST_REJECT_WORDS) {
      if (norm === noWord || norm.startsWith(noWord + ' ') || norm.endsWith(' ' + noWord) || norm.includes(noWord)) {
        return {
          handled: true,
          type: 'reject',
          replyText: 'Radd kiya gaya',
          actionId: 'confirm.no',
        };
      }
    }
  }

  return { handled: false };
}
