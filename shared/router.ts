// shared/router.ts — Intent router for multilingual voice input
// Pipeline: raw → normalize → parseNumbers → parseDates → intent match → entity extraction

import { normalize } from './normalize.js';
import { detectLanguageSwitch } from './langSwitch.js';
import { parseNumbers, type ParsedNumber } from './numbers.js';
import { parseDates, type ParsedDate } from './dates.js';
import type { RouterResult } from './types.js';
import { resolveModule } from './resolver.js';
import { MODULE_REGISTRY } from './modules.js';

// ── Intent patterns ──
// Each pattern: [regex or keywords, intent, module, needsConfirmation, entityExtractor?]

interface IntentRule {
  patterns: RegExp[];
  intent: string;
  module: string | null;
  needsConfirmation: boolean;
  priority: number; // higher = matched first
}

const INTENT_RULES: IntentRule[] = [
  // ── Session control (must not match "dispute band karo") ──
  {
    patterns: [/^(band karo|stop|बंद करो|बंद|ruko)$/, /(?<!dispute\s)(?:^|\s)(band karo|बंद करो)(?:\s|$)/, /\b(stop|ruko)\b/],
    intent: 'session.stop', module: null, needsConfirmation: false, priority: 95,
  },

  // ── Confirmation ──
  {
    patterns: [/^(haan\s+bhejo|हाँ\s+भेजो|confirm\s+and\s+send|haan\s+send\s+karo)$/i],
    intent: 'confirm.yes_and_send', module: null, needsConfirmation: false, priority: 100,
  },
  {
    patterns: [/^(bhejo|भेजो|send|send\s+karo)$/i],
    intent: 'confirm.ask_first', module: null, needsConfirmation: false, priority: 100,
  },
  {
    patterns: [/^(haan|haan ji|हाँ|हां|sahi hai|सही है|theek hai|ठीक है|yes|ok|confirm)$/i],
    intent: 'confirm.yes', module: null, needsConfirmation: false, priority: 99,
  },
  {
    patterns: [/^(nahi|नहीं|galat hai|गलत|cancel|no)$/i],
    intent: 'confirm.no', module: null, needsConfirmation: false, priority: 99,
  },

  // ── Debug ──
  {
    patterns: [/\b(debug dikhao|debug show|debug)\b/],
    intent: 'debug.show', module: null, needsConfirmation: false, priority: 95,
  },

  // ── Help ──
  {
    patterns: [/\b(kya kar sakte ho|help|madad|मदद|क्या कर सकते हो)\b/],
    intent: 'help', module: null, needsConfirmation: false, priority: 90,
  },

  // ── Language switch ──
  {
    patterns: [
      /(?:sab kuch hindi|hindi mein|switch.*hindi|हिंदी में|हिन्दी|हिंदी)/,
      /(?:kannada mein|switch.*kannada|ಕನ್ನಡ)/,
      /(?:marathi.*mein|switch.*marathi|मराठी\s*मध्ये|मराठी\s*में|मराठी)/,
      /(?:english mein|switch.*english|अंग्रेजी)/,
      /(?:ಕನ್ನಡದಲ್ಲಿ|ಹಿಂದಿಯಲ್ಲಿ|ಮರಾಠಿಯಲ್ಲಿ|ಇಂಗ್ಲಿಷ್|मराठीत|हिंदीत|इंग्रजी|कन्नड)/,
    ],
    intent: 'lang.switch', module: null, needsConfirmation: false, priority: 88,
  },

  // ── Navigation ──
  {
    patterns: [/\b(peeche jao|back|पीछे|वापस)\b/],
    intent: 'nav.back', module: null, needsConfirmation: false, priority: 85,
  },
  // ── Risk / FutureSight ──
  {
    patterns: [
      /\b(kis order mein risk|kaun.*kaam ruke|risk hai|at risk)\b/,
      /\b(risk|जोखिम)\b.*\b(hai|है|dikhao|show)\b/,
    ],
    intent: 'risk.query', module: 'futuresight', needsConfirmation: false, priority: 84,
  },
  // ── History screen ──
  {
    patterns: [/\b(history dikhao|हिस्ट्री दिखाओ)\b/],
    intent: 'nav.open', module: 'history', needsConfirmation: false, priority: 83,
  },
  {
    patterns: [
      /\b(kholiye|kholo|khol do|kholna hai|open|dikha do|show|display|pe jao|mein jao|go to|pe chalo|le chalo|navigate|खोलो|खोलिए|ले चलो)\b/i,
      /\b(promise ledger|chainmind|futuresight|visual promise|dispute twin|service dna|daily hisaab)\b/i,
    ],
    intent: 'nav.open', module: null, needsConfirmation: false, priority: 82,
  },
  // ── Order history: "X ki/ka history" (customer + history, NOT bare "history dikhao") ──
  {
    patterns: [/\b\w+\s+(?:ji\s+)?(?:ki|ka)\s+history\b/],
    intent: 'order.history', module: 'promise-ledger', needsConfirmation: false, priority: 81,
  },

  // ── Dispute (higher priority than session.stop so "dispute band karo" matches here) ──
  {
    patterns: [/\b(dispute|vivaad|विवाद)\b.*\b(dikhao|show|दिखाओ)\b/],
    intent: 'dispute.show', module: 'dispute-twin', needsConfirmation: false, priority: 97,
  },
  {
    patterns: [/\b(resolution propose|propose resolution)\b/],
    intent: 'dispute.propose', module: 'dispute-twin', needsConfirmation: true, priority: 97,
  },
  {
    patterns: [/\bdispute\b.*\b(band|close|बंद)\b/],
    intent: 'dispute.close', module: 'dispute-twin', needsConfirmation: true, priority: 97,
  },

  // ── Spec / VisualPromise ──
  {
    patterns: [/\b(spec bhejo|spec share|spec send)\b/],
    intent: 'spec.share', module: 'visual-promise', needsConfirmation: true, priority: 73,
  },
  {
    patterns: [
      /\b(kar do|change|badal|बदल)\b.*\b(colour|color|collar|sleeve|fabric)\b/,
      /\b(colour|color|collar|sleeve|fabric)\b.*\b(kar do|change|badal|बदल)\b/,
    ],
    intent: 'spec.revise', module: 'visual-promise', needsConfirmation: true, priority: 72,
  },
  {
    patterns: [/\b(collar|sleeve|colour|color|fabric|cut|finish|measurement)\b/],
    intent: 'spec.create', module: 'visual-promise', needsConfirmation: true, priority: 70,
  },

  // ── Service DNA (must be higher priority than nav history) ──
  {
    patterns: [/\b(bike|car|splendor|activa|scooty)\b.*\b(history|service|सर्विस)\b/],
    intent: 'service.query', module: 'service-dna', needsConfirmation: false, priority: 84,
  },
  {
    patterns: [/\b(service record jodo|service add)\b/],
    intent: 'service.add', module: 'service-dna', needsConfirmation: true, priority: 84,
  },

  // ── FutureSight briefing ──
  {
    patterns: [/\b(subah ka briefing|morning briefing|briefing)\b/],
    intent: 'briefing', module: 'futuresight', needsConfirmation: false, priority: 65,
  },

  // ── Dependencies / ChainMind ──
  {
    patterns: [
      /\b(nahi aaya|nahi aayi|not arrived|नहीं आया|delayed)\b/,
      // "Screen Glass late hai", "glass part delay ho gaya", "part mein der hai"
      /\b(late|delay|der)\s+(hai|ho gaya|ho gayi|ho raha hai|hua|है|हो गया)\b/,
      /\b(part|parts)\b.*\b(late|delay)\b/,
    ],
    intent: 'dep.delay', module: 'chainmind', needsConfirmation: true, priority: 63,
  },
  {
    // "Karan ji ke order mein Screen Glass part jodo", "Screen Glass part link karo"
    patterns: [/\b(part|parts|पार्ट)\s+(jodo|jod do|lagao|link karo|add karo|जोड़ो)\b/],
    intent: 'dep.link', module: 'chainmind', needsConfirmation: true, priority: 61,
  },
  {
    patterns: [/\b(chahiye|need|चाहिए)\b.*\b(part|brake|chain|material|item)\b/],
    intent: 'dep.link', module: 'chainmind', needsConfirmation: true, priority: 60,
  },
  {
    patterns: [/\b(part|brake|chain|material|item)\b.*\b(chahiye|need|चाहिए)\b/],
    intent: 'dep.link', module: 'chainmind', needsConfirmation: true, priority: 60,
  },
  {
    patterns: [
      /\b(aayega|aayegi|arrive|आएगा|आएगी)\b/,
      /\btak\s+(aayega|aayegi)\b/,
      /\b\w+\s+(?:friday|monday|tuesday|wednesday|thursday|saturday|sunday|kal|parso)\s+tak\s+aayega\b/,
    ],
    intent: 'dep.update', module: 'chainmind', needsConfirmation: true, priority: 60,
  },

  // ── Order operations (must be below nav and special intents) ──
  {
    patterns: [/\b(verify karo|verify|वेरिफ़ाई)\b/],
    intent: 'order.verify', module: 'promise-ledger', needsConfirmation: false, priority: 55,
  },
  {
    patterns: [/\b(kya bola tha|replay|sunao|सुनाओ|रीप्ले)\b/],
    intent: 'order.replay', module: 'promise-ledger', needsConfirmation: false, priority: 55,
  },
  {
    patterns: [
      /\b(aaj|kal|parso)\b.*\b(kiska paisa|due|kya due)\b/,
      /\b(kiska paisa|due|kya due)\b.*\b(aaj|kal|parso)\b/,
      /\b(list|sabhi order|all orders|सभी ऑर्डर)\b/,
    ],
    intent: 'order.list', module: 'promise-ledger', needsConfirmation: false, priority: 52,
  },

  // ── order.payment: "X ne Y aur diye" ──
  {
    patterns: [
      /\bne\b.*\b(diye|diya|dia|paid|payment|दिए|दिया|पेमेंट)\b/,
      /\b(payment|पेमेंट)\b.*\b(mila|aaya|आया|मिला)\b/,
      /\b(aur diye|aur diya)\b/,
    ],
    intent: 'order.payment', module: 'promise-ledger', needsConfirmation: true, priority: 50,
  },

  // ── order.date: "X ka delivery Friday kar do" ──
  {
    patterns: [
      /\b(delivery|deliver|डिलीवरी)\b.*\b(kar do|karo|change|badal|बदल)\b/,
      /\b(kar do|karo|change|badal)\b.*\b(delivery|डिलीवरी)\b/,
      /\b(friday|monday|tuesday|wednesday|thursday|saturday|sunday|kal|parso)\b.*\b(kar do|karo)\b/,
    ],
    intent: 'order.date', module: 'promise-ledger', needsConfirmation: true, priority: 48,
  },

  // ── order.amend ──
  {
    patterns: [
      /\b(mein|me)\b.*\b(blue|black|red|white|green)\b/,
      /\b(shirts?|kurte?|pants?|pieces?)\b.*\b(mein|me)\b/,
      /\b(wale|wali)\b.*\b(mein|me)\b/,
    ],
    intent: 'order.amend', module: 'promise-ledger', needsConfirmation: true, priority: 45,
  },

  // ── Sending ──
  {
    patterns: [
      /\bko\b$/,
      /\b(ko bhejo|ko send|को भेजो|sabko|सबको)\b/,
    ],
    intent: 'send.target', module: null, needsConfirmation: false, priority: 42,
  },

  // ── order.new: the catch-all for new orders (name + amount pattern) ──
  // This is intentionally lower priority so more specific intents match first
  {
    patterns: [
      /\b(ka|ke|ki)\b.*\b(advance|एडवांस)\b/,
      /\b(naya order|new order|नया ऑर्डर)\b/,
    ],
    intent: 'order.new', module: 'promise-ledger', needsConfirmation: true, priority: 40,
  },

  // ── Hisaab ──
  {
    patterns: [/\b(aaj ka hisaab|hisaab|daily hisaab|हिसाब)\b/],
    intent: 'hisaab', module: 'daily-hisaab', needsConfirmation: false, priority: 35,
  },

  // ── Stock ──
  {
    patterns: [/\b(khatam|out of stock|stock|स्टॉक)\b/],
    intent: 'stock.update', module: 'stock', needsConfirmation: true, priority: 35,
  },

  // ── Reminder ──
  {
    patterns: [/\b(yaad dilana|remind|reminder|रिमाइंडर)\b/],
    intent: 'reminder.create', module: 'reminders', needsConfirmation: true, priority: 35,
  },

  // ── Quote ──
  {
    patterns: [/\b(quote|कोट)\b.*\b(do|दो|bhejo)\b/],
    intent: 'quote.create', module: 'quote', needsConfirmation: true, priority: 35,
  },

  // ── Broadcast ──
  {
    patterns: [/\b(sabko.*bhejo|broadcast|ब्रॉडकास्ट)\b/],
    intent: 'broadcast.create', module: 'broadcast', needsConfirmation: true, priority: 35,
  },

  // ── Job card ──
  {
    patterns: [/\b(job card|chain aur|ho gaya|parts ka wait|ready)\b/],
    intent: 'job.create', module: 'job-card', needsConfirmation: true, priority: 33,
  },
];

// ── Entity extractors ──

/**
 * Extract the customer name from text: up to 3 name words right before the first anchor.
 * Anchors: "ji" (kept: "Sharma ji"), a particle (ne/ka/ki/ke/ko, का/की/के/को/ने) or a number ("Ravi 500").
 * "Meena Joshi ka 5000 ka order" → "Meena Joshi"; "मीना जोशी का 5000" → "मीना जोशी"; "aaj ka hisaab" → null.
 */
function extractCustomerName(text: string): string | null {
  const tokens = String(text || '').replace(/[,.!?।;:()"“”]/g, ' ').split(/\s+/).filter(Boolean);
  const low = tokens.map((t) => t.toLowerCase());
  for (let i = 0; i < tokens.length; i++) {
    const w = low[i];
    const isJi = JI_WORDS.has(w);
    const isAnchor = isJi || PARTICLES.has(w) || isNumberToken(w);
    if (!isAnchor || i === 0) continue;
    const words: string[] = [];
    for (let j = i - 1; j >= 0 && words.length < 3; j--) {
      if (!isNameWord(low[j])) break;
      words.unshift(tokens[j]);
    }
    if (!words.length) continue;
    const name = words.map(capitalize).join(' ');
    return isJi ? `${name} ${w === 'जी' ? 'जी' : 'ji'}` : name;
  }
  return null;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

const JI_WORDS = new Set(['ji', 'jee', 'जी']);
const PARTICLES = new Set(['ne', 'ka', 'ki', 'ke', 'ko', 'का', 'की', 'के', 'को', 'ने']);
const NUMBER_WORDS = new Set([
  'ek', 'do', 'teen', 'char', 'chaar', 'paanch', 'panch', 'chhe', 'che', 'saat', 'aath', 'nau', 'das', 'bees', 'pachas', 'sau',
  'hazaar', 'hazar', 'hajar', 'lakh', 'hundred', 'thousand', 'one', 'two', 'three', 'four', 'five', 'ten',
  'एक', 'दो', 'तीन', 'चार', 'पांच', 'पाँच', 'सौ', 'हज़ार', 'हजार', 'लाख',
]);
function isNumberToken(w: string): boolean {
  return /^(₹|rs\.?)?[\d,]+(\.\d+)?$/.test(w) || /^[०-९,]+$/.test(w) || NUMBER_WORDS.has(w);
}

const COMMON_WORDS = new Set([
  'aaj', 'kal', 'parso', 'kiska', 'kya', 'sabhi', 'sab', 'us', 'is',
  'naya', 'new', 'promise', 'delivery', 'payment', 'advance', 'order',
  'mein', 'mera', 'tera', 'uska', 'iska', 'yeh', 'woh', 'koi',
  'ek', 'do', 'teen', 'char', 'paanch', 'total', 'balance',
  // words that sit before a name but are not part of it
  'aur', 'se', 'liye', 'wala', 'wali', 'rupaye', 'rupay', 'rupees', 'rs', 'ka', 'ki', 'ke', 'ko', 'ne', 'ji', 'jee',
  'for', 'the', 'of', 'to', 'from', 'and', 'a', 'an', 'customer', 'grahak', 'banao', 'likho', 'karo', 'diye', 'diya', 'hai',
  'dikhao', 'kholo', 'open', 'show', 'add', 'save', 'mere', 'meri', 'humara', 'hamara', 'abhi', 'bhi',
  'नया', 'ऑर्डर', 'आज', 'कल', 'और', 'से', 'लिए', 'में', 'ग्राहक', 'रुपये', 'एडवांस',
]);

function isCommonWord(word: string): boolean {
  return COMMON_WORDS.has(word.toLowerCase());
}

function isNameWord(w: string): boolean {
  return /^[a-zऀ-ॿ]{2,}$/i.test(w) && !isCommonWord(w) && !isNumberToken(w) && !JI_WORDS.has(w) && !PARTICLES.has(w);
}

/**
 * Extract language target from a language switch command.
 */
/**
 * Part name before "part jodo" / "late hai" / "nahi aaya".
 * "karan ji ke order mein screen glass part jodo" -> "screen glass"
 * "screen glass late hai" -> "screen glass"
 */
function extractPartName(text: string): string | null {
  const m = text.match(
    /^(.{1,80}?)\s+(?:part\s+|parts\s+)?(?:jodo|jod do|lagao|link karo|add karo|late|delay|der|nahi aaya|nahi aayi|abhi tak nahi)\b/,
  );
  if (!m) return null;
  // keep only what follows the last "mein/me/ke liye" ("karan ji ke order mein screen glass" -> "screen glass")
  const tail = m[1].split(/\b(?:mein|me|ke liye)\s+/).pop() || '';
  const name = tail.replace(/\b(ka|ki|ke|wala|wali|part|parts|abhi|bhi|tak)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name || /^(order|mera|meri|yeh|ye|woh|wo)$/.test(name)) return null;
  return name;
}

function extractLanguageTarget(text: string): string | null {
  const sw = detectLanguageSwitch(text);
  if (sw) return sw;
  if (/hindi|हिंदी|हिन्दी/.test(text)) return 'hi-IN';
  if (/kannada|ಕನ್ನಡ|कन्नड/.test(text)) return 'kn-IN';
  if (/marathi|मराठी|ಮರಾಠಿ/.test(text)) return 'mr-IN';
  if (/english|अंग्रेजी|अंग्रेज़ी|इंग्लिश|इंग्रजी|ಇಂಗ್ಲಿಷ್/.test(text)) return 'en-IN';
  return null;
}

/**
 * Extract module target from a navigation command using fuzzy resolver.
 */
function extractNavTarget(text: string): string | null {
  const res = resolveModule(text);
  if (res.matched) return res.matched.id;
  return null;
}

/**
 * Build entities for order.new from parsed numbers and dates.
 */
function extractOrderEntities(
  text: string,
  numbers: ParsedNumber[],
  dates: ParsedDate[]
): { entities: Record<string, unknown>; missing: string[] } {
  const entities: Record<string, unknown> = {};
  const missing: string[] = [];

  // Customer name
  const customer = extractCustomerName(text);
  if (customer) entities.customer_name = customer;
  else missing.push('customer_name');

  // Amount parsing: look for total and advance
  if (numbers.length >= 2) {
    // Determine which number is total and which is advance.
    // The word "advance" (or "एडवांस") appearing after the second number means
    // the second is advance. If "advance" appears before or near the first number,
    // the first is advance.
    const advanceIdx = text.indexOf('advance');
    const advanceIdxDev = text.indexOf('एडवांस');
    const advPos = advanceIdx >= 0 ? advanceIdx : advanceIdxDev;

    // Find the text positions of each number
    const firstNumEnd = numbers[0].endWord;
    const secondNumStart = numbers[1].startWord;

    // If "advance" appears and is closer to / after the second number, second is advance
    // Default: first is total, second is advance (most common: "2000 ka 1000 advance")
    if (advPos >= 0) {
      // Check if "advance" appears in the tokens before the first number
      const tokens = text.split(/\s+/);
      const advTokenIdx = tokens.findIndex(t => t === 'advance' || t === 'एडवांस');
      if (advTokenIdx >= 0 && advTokenIdx < numbers[0].startWord) {
        // "advance 1000, total 2000" — first is advance
        entities.advance_paid = numbers[0].value;
        entities.total_amount = numbers[1].value;
      } else {
        // Default: first is total, second is advance
        entities.total_amount = numbers[0].value;
        entities.advance_paid = numbers[1].value;
      }
    } else {
      // No "advance" keyword; assume first is total, second is advance
      entities.total_amount = numbers[0].value;
      entities.advance_paid = numbers[1].value;
    }
    entities.balance = (entities.total_amount as number) - (entities.advance_paid as number);
  } else if (numbers.length === 1) {
    entities.total_amount = numbers[0].value;
    missing.push('advance_paid');
  } else {
    missing.push('total_amount');
  }

  // Date: check context — "pay karna hai" vs "delivery"
  if (dates.length > 0) {
    const paymentCtx = /pay|paisa|payment|पेमेंट/.test(text);
    const deliveryCtx = /deliver|delivery|डिलीवरी/.test(text);
    if (paymentCtx) {
      entities.payment_due_date = dates[0].date;
    } else if (deliveryCtx) {
      entities.delivery_date = dates[0].date;
    } else {
      // Default: payment due date if "baad" / "din" present, else general
      entities.payment_due_date = dates[0].date;
    }
  }

  // Cross-check balance
  if (entities.total_amount !== undefined && entities.advance_paid !== undefined) {
    const computed = (entities.total_amount as number) - (entities.advance_paid as number);
    if (computed < 0) {
      // Advance exceeds total — flag
      missing.push('balance_mismatch');
    }
    entities.balance = computed;
  }

  return { entities, missing };
}

/**
 * Build entities for order.payment.
 */
function extractPaymentEntities(
  text: string,
  numbers: ParsedNumber[]
): { entities: Record<string, unknown>; missing: string[] } {
  const entities: Record<string, unknown> = {};
  const missing: string[] = [];

  const customer = extractCustomerName(text);
  if (customer) entities.customer_name = customer;
  else missing.push('customer_name');

  if (numbers.length > 0) {
    entities.amount = numbers[0].value;
  } else {
    missing.push('amount');
  }

  return { entities, missing };
}

export function splitCompoundClauses(text: string): string[] {
  if (/\b(aur\s+diye|aur\s+pay|aur\s+payment)\b/i.test(text)) {
    return [text.trim()];
  }
  const parts = text.split(/\s+(?:aur|phir|uske baad|then|and|और|फिर|त्यानंतर)\s+/i);
  if (parts.length > 1) {
    return parts.map((p) => p.trim()).filter(Boolean).slice(0, 3);
  }
  return [text.trim()];
}

/**
 * Main router function with compound clause support.
 */
export function route(raw: string): RouterResult {
  const clauses = splitCompoundClauses(raw);
  if (clauses.length > 1) {
    const routedClauses = clauses.map((c) => routeSingle(c));
    return {
      ...routedClauses[0],
      clauses: routedClauses,
    };
  }
  return routeSingle(raw);
}

function routeSingle(raw: string): RouterResult {
  const normalized = normalize(raw);

  if (!normalized) {
    return {
      intent: 'unknown',
      module: null,
      entities: {},
      missing: [],
      needsConfirmation: false,
      confidence: 0,
      raw,
      normalized: '',
    };
  }

  const numbers = parseNumbers(normalized);
  const dates = parseDates(normalized);

  // Sort rules by priority descending
  const sortedRules = [...INTENT_RULES].sort((a, b) => b.priority - a.priority);

  for (const rule of sortedRules) {
    for (const pattern of rule.patterns) {
      if (pattern.test(normalized)) {
        let entities: Record<string, unknown> = {};
        let missing: string[] = [];
        let module = rule.module;

        // Extract entities based on intent
        switch (rule.intent) {
          case 'order.new': {
            const result = extractOrderEntities(normalized, numbers, dates);
            entities = result.entities;
            missing = result.missing;
            break;
          }
          case 'order.payment': {
            const result = extractPaymentEntities(normalized, numbers);
            entities = result.entities;
            missing = result.missing;
            break;
          }
          case 'order.date': {
            const customer = extractCustomerName(normalized);
            if (customer) entities.customer_name = customer;
            else missing.push('customer_name');
            if (dates.length > 0) {
              entities.delivery_date = dates[0].date;
            } else missing.push('delivery_date');
            break;
          }
          case 'order.history':
          case 'order.replay':
          case 'order.verify': {
            const customer = extractCustomerName(normalized);
            if (customer) entities.customer_name = customer;
            break;
          }
          case 'order.amend': {
            const customer = extractCustomerName(normalized);
            if (customer) entities.customer_name = customer;
            // Extract spec details from text
            entities.specification = normalized;
            break;
          }
          case 'lang.switch': {
            const lang = extractLanguageTarget(normalized);
            if (lang) entities.language = lang;
            break;
          }
          case 'nav.open': {
            if (!module) {
              const navRes = resolveModule(raw) || resolveModule(normalized);
              if (navRes && navRes.matched && navRes.confidence >= 0.75) {
                if (navRes.ambiguous) {
                  return {
                    intent: 'nav.ambiguous',
                    module: null,
                    entities: {
                      options: [navRes.ambiguous[0].id, navRes.ambiguous[1].id],
                      prompt: `${navRes.ambiguous[0].labels.en} ya ${navRes.ambiguous[1].labels.en}?`,
                    },
                    missing: [],
                    needsConfirmation: false,
                    confidence: 0.75,
                    raw,
                    normalized,
                  };
                }
                module = navRes.matched.id;
              } else {
                const target = extractNavTarget(normalized);
                if (target) module = target;
              }
            }
            entities.target = module;
            break;
          }
          case 'send.target': {
            const customer = extractCustomerName(normalized);
            if (customer) entities.customer_name = customer;
            if (/sabko|सबको|all/.test(normalized)) entities.all = true;
            break;
          }
          case 'dep.link':
          case 'dep.update':
          case 'dep.delay': {
            // Extract dependency name (part name like "brake pad")
            const named = extractPartName(normalized);
            const depMatch = normalized.match(/\b(brake\s*pad|chain|part|material|(?:\w+\s+pad))\b/i);
            if (named) entities.dependency_name = named;
            else if (depMatch) entities.dependency_name = depMatch[0];
            const customer = extractCustomerName(normalized);
            if (customer) entities.customer_name = customer;
            if (dates.length > 0) entities.expected_date = dates[0].date;
            break;
          }
          case 'risk.query': {
            // No specific entities needed
            break;
          }
          case 'service.query': {
            const customer = extractCustomerName(normalized);
            if (customer) entities.customer_name = customer;
            // Extract asset name
            const assetMatch = normalized.match(/\b(bike|car|splendor|activa|scooty|scooter)\b/i);
            if (assetMatch) entities.asset = assetMatch[0];
            break;
          }
          case 'spec.create':
          case 'spec.revise': {
            // Extract spec fields
            // Whose order the spec belongs to, and the spoken spec itself (VisualPromise <-> order)
            const specCustomer = extractCustomerName(normalized);
            if (specCustomer) entities.customer_name = specCustomer;
            entities.specification = normalized;
            const colourMatch = normalized.match(/\b(?:colour|color)\s+(\w+)/);
            if (colourMatch) entities.colour = colourMatch[1];
            const collarMatch = normalized.match(/\b(?:collar)\s+(\w+)/);
            if (collarMatch) entities.collar = collarMatch[1];
            const sleeveMatch = normalized.match(/\b(?:sleeve)\s+(\w+)/);
            if (sleeveMatch) entities.sleeve = sleeveMatch[1];
            break;
          }
          case 'service.add': {
            // Whose vehicle/asset, what was done, and the cost (ServiceDNA <-> order)
            const svcCustomer = extractCustomerName(normalized);
            if (svcCustomer) entities.customer_name = svcCustomer;
            if (numbers.length > 0) entities.amount = numbers[0].value;
            entities.details = normalized;
            break;
          }
          case 'confirm.edit': {
            // Extract corrected values
            if (numbers.length > 0) {
              if (/\badvance\b/i.test(normalized)) {
                entities.corrected_advance = numbers[0].value;
              } else {
                entities.corrected_value = numbers[0].value;
              }
            }
            break;
          }
          default:
            break;
        }

        // Add numbers and dates to entities if present and not already extracted
        if (numbers.length > 0 && !entities.total_amount && !entities.amount) {
          entities._numbers = numbers.map(n => n.value);
        }
        if (dates.length > 0 && !entities.delivery_date && !entities.payment_due_date && !entities.expected_date) {
          entities._dates = dates.map(d => d.date);
        }

        return {
          intent: rule.intent,
          module: module,
          entities,
          missing,
          needsConfirmation: rule.needsConfirmation,
          confidence: 0.85,
          raw,
          normalized,
        };
      }
    }
  }

  // ── Fallback: try to detect order.new by presence of name + number ──
  const customer = extractCustomerName(normalized);
  if (customer && numbers.length > 0) {
    const result = extractOrderEntities(normalized, numbers, dates);
    return {
      intent: 'order.new',
      module: 'promise-ledger',
      entities: result.entities,
      missing: result.missing,
      needsConfirmation: true,
      confidence: 0.6,
      raw,
      normalized,
    };
  }

  // ── Confirm edit: correction while proposal pending ──
  // "nahi, 7000 tha" or "advance 1500 hai"
  if (numbers.length > 0 && /\b(tha|hai|था|है|nahi|advance)\b/i.test(normalized)) {
    const isAdv = /\badvance\b/i.test(normalized);
    return {
      intent: 'confirm.edit',
      module: null,
      entities: {
        corrected_value: !isAdv ? numbers[0].value : undefined,
        corrected_advance: isAdv ? numbers[0].value : undefined,
      },
      missing: [],
      needsConfirmation: false,
      confidence: 0.7,
      raw,
      normalized,
    };
  }

  // ── Fuzzy navigation fallback: bare module name or functional navigation query ──
  const navFallback = resolveModule(raw) || resolveModule(normalized);
  if (navFallback && navFallback.matched && navFallback.confidence >= 0.75) {
    if (navFallback.ambiguous) {
      return {
        intent: 'nav.ambiguous',
        module: null,
        entities: {
          options: [navFallback.ambiguous[0].id, navFallback.ambiguous[1].id],
          prompt: `${navFallback.ambiguous[0].labels.en} ya ${navFallback.ambiguous[1].labels.en}?`,
        },
        missing: [],
        needsConfirmation: false,
        confidence: 0.75,
        raw,
        normalized,
      };
    }
    return {
      intent: 'nav.open',
      module: navFallback.matched.id,
      entities: { target: navFallback.matched.id },
      missing: [],
      needsConfirmation: false,
      confidence: navFallback.confidence,
      raw,
      normalized,
    };
  }

  return {
    intent: 'unknown',
    module: null,
    entities: {},
    missing: [],
    needsConfirmation: false,
    confidence: 0,
    raw,
    normalized,
  };
}

export interface PartialField<T = any> {
  value: T;
  confidence: number;
  locked: boolean;
}

export interface PartialParseResult {
  intentGuess: string;
  fields: {
    customer?: PartialField<string>;
    item?: PartialField<string>;
    total?: PartialField<number>;
    advance?: PartialField<number>;
    balance?: PartialField<number>;
    due?: PartialField<string>;
    [key: string]: PartialField<any> | undefined;
  };
  stable: boolean;
  raw: string;
}

export type PartialDraftResult = PartialParseResult;

export function parsePartial(
  text: string,
  context?: { previousFields?: PartialParseResult['fields'] }
): PartialParseResult {
  const normalized = normalize(text);
  const prev = context?.previousFields || {};

  const numbers = parseNumbers(normalized);
  const dates = parseDates(normalized);
  const customer = extractCustomerName(normalized);

  const fields: PartialParseResult['fields'] = {};

  // Customer
  if (customer) {
    const isLocked = prev.customer?.value === customer;
    fields.customer = {
      value: customer,
      confidence: 0.85,
      locked: isLocked,
    };
  }

  // Item extraction
  const itemMatch = normalized.match(/\b(kurte?|shirts?|pants?|suit|coat|bike|splendor|activa)\b/i);
  if (itemMatch) {
    const itemVal = itemMatch[0];
    const isLocked = prev.item?.value === itemVal;
    fields.item = {
      value: itemVal,
      confidence: 0.8,
      locked: isLocked,
    };
  }

  // Numbers (total, advance, balance)
  if (numbers.length >= 2) {
    const totalVal = numbers[0].value;
    const advVal = numbers[1].value;
    const balVal = totalVal - advVal;

    fields.total = {
      value: totalVal,
      confidence: 0.9,
      locked: prev.total?.value === totalVal,
    };
    fields.advance = {
      value: advVal,
      confidence: 0.9,
      locked: prev.advance?.value === advVal,
    };
    fields.balance = {
      value: balVal,
      confidence: 0.9,
      locked: prev.balance?.value === balVal,
    };
  } else if (numbers.length === 1) {
    const val = numbers[0].value;
    if (/\badvance|jama\b/i.test(normalized)) {
      fields.advance = {
        value: val,
        confidence: 0.85,
        locked: prev.advance?.value === val,
      };
    } else {
      fields.total = {
        value: val,
        confidence: 0.8,
        locked: prev.total?.value === val,
      };
    }
  }

  // Due Date
  if (dates.length > 0) {
    const dVal = dates[0].date;
    fields.due = {
      value: dVal,
      confidence: 0.85,
      locked: prev.due?.value === dVal,
    };
  }

  // Determine intentGuess
  let intentGuess = 'unknown';
  const hasNavVerb = /\b(khol|kholo|kholiye|kholna|open|dikha|dikhao|show|jao|chalo|le chalo)\b/i.test(normalized);
  const navRes = resolveModule(text) || resolveModule(normalized);
  
  if (hasNavVerb && navRes && navRes.matched) {
    intentGuess = 'nav.open';
  } else if (!customer && numbers.length === 0 && navRes && navRes.matched && navRes.confidence >= 0.9) {
    intentGuess = 'nav.open';
  } else if (/\b(nahi|galat|badlo|sudharo)\b/i.test(normalized) && (numbers.length > 0 || customer || dates.length > 0)) {
    intentGuess = 'confirm.edit';
  } else if (fields.total || fields.customer || /\b(order|advance)\b/i.test(normalized)) {
    intentGuess = 'order.new';
  } else if (/\b(ne|diye|paid|payment)\b/i.test(normalized)) {
    intentGuess = 'order.payment';
  } else if (hasNavVerb) {
    intentGuess = 'nav.open';
  }

  // Stable if at least two key fields are locked
  const lockedCount = Object.values(fields).filter((f) => f?.locked).length;
  const stable = lockedCount >= 2;

  return {
    intentGuess,
    fields,
    stable,
    raw: text,
  };
}

export { extractCustomerName, extractLanguageTarget, extractNavTarget };
