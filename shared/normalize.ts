// shared/normalize.ts — Text normalization for multilingual voice input

/** Devanagari digit map (0-9) */
const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

/** Kannada digit map */
const KANNADA_DIGITS: Record<string, string> = {
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4',
  '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
};

/** Marathi uses Devanagari digits — same map */

/** Filler words to remove */
const FILLERS = new Set([
  'matlab', 'um', 'uh', 'acha', 'achha', 'hmm', 'hm',
  'toh', 'so', 'like', 'basically', 'actually',
  'मतलब', 'अच्छा', 'तो',
]);

/** Devanagari → Latin alias table for module and domain words */
const DEVANAGARI_ALIASES: Record<string, string> = {
  'प्रॉमिस लेजर': 'promise ledger',
  'प्रॉमिस': 'promise',
  'लेजर': 'ledger',
  'फ्यूचरसाइट': 'futuresight',
  'चेनमाइंड': 'chainmind',
  'विजुअल प्रॉमिस': 'visual promise',
  'डिस्प्यूट ट्विन': 'dispute twin',
  'सर्विस डीएनए': 'service dna',
  'एडवांस': 'advance',
  'डिलीवरी': 'delivery',
  'पेमेंट': 'payment',
  'बैलेंस': 'balance',
  'हिस्ट्री': 'history',
  'ऑर्डर': 'order',
  'स्टॉक': 'stock',
  'रिमाइंडर': 'reminder',
  'कोट': 'quote',
  'ब्रॉडकास्ट': 'broadcast',
  'जॉब कार्ड': 'job card',
  'हिसाब': 'hisaab',
};

/**
 * Convert Devanagari and Kannada digits to ASCII.
 */
function convertDigits(text: string): string {
  let result = '';
  for (const ch of text) {
    result += DEVANAGARI_DIGITS[ch] ?? KANNADA_DIGITS[ch] ?? ch;
  }
  return result;
}

/**
 * Replace Devanagari aliases with their Latin equivalents.
 * Sorted by length descending so multi-word aliases match first.
 */
function replaceAliases(text: string): string {
  const sortedKeys = Object.keys(DEVANAGARI_ALIASES).sort((a, b) => b.length - a.length);
  let result = text;
  for (const key of sortedKeys) {
    // Case-insensitive replacement
    const idx = result.indexOf(key);
    if (idx !== -1) {
      result = result.slice(0, idx) + DEVANAGARI_ALIASES[key] + result.slice(idx + key.length);
    }
  }
  return result;
}

/**
 * Remove filler words, preserving "ji" when part of a name.
 * "Sharma ji" → kept. "ji" alone or as filler → removed only if standalone filler.
 * We keep "ji" always since it's typically part of respectful names.
 */
function removeFillers(words: string[]): string[] {
  return words.filter(w => !FILLERS.has(w));
}

/**
 * Strip punctuation except ₹ and commas inside numbers.
 */
function stripPunctuation(text: string): string {
  // Keep ₹, keep commas between digits, remove other punctuation
  return text.replace(/[।?!;:\-–—""''"\[\]{}()\/.\\]/g, ' ')
    .replace(/,(?!\d)/g, ' ') // remove commas not followed by digit
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Full normalization pipeline.
 * raw → lowercase → convert digits → replace Devanagari aliases →
 * strip punctuation → remove fillers → trim.
 */
export function normalize(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw.trim().toLowerCase();
  text = convertDigits(text);
  text = replaceAliases(text);
  text = stripPunctuation(text);

  const words = text.split(/\s+/).filter(Boolean);
  const cleaned = removeFillers(words);

  return cleaned.join(' ');
}

export { convertDigits, replaceAliases, removeFillers, stripPunctuation, DEVANAGARI_ALIASES, FILLERS };
