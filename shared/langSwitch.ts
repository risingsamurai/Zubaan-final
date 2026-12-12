// shared/langSwitch.ts — "switch the whole app to <language>" from a phrase in en, hi, kn or mr.
// Pure code, used by the client fast path before any network call (Gemini is only a fallback
// for phrases this table does not cover). Returns the BCP-47 code the recognizer and voice use.

export type AppLanguage = 'hi-IN' | 'en-IN' | 'kn-IN' | 'mr-IN';

/** Names of each target language as owners say them, in all four languages and scripts. */
export const LANGUAGE_NAMES: Record<AppLanguage, string[]> = {
  'hi-IN': ['hindi', 'hindee', 'हिंदी', 'हिन्दी', 'हिंदीत', 'ಹಿಂದಿ', 'ಹಿಂದಿಯಲ್ಲಿ'],
  'en-IN': ['english', 'angrezi', 'angreji', 'अंग्रेजी', 'अंग्रेज़ी', 'इंग्लिश', 'इंग्रजी', 'इंग्रजीत', 'ಇಂಗ್ಲಿಷ್', 'ಇಂಗ್ಲೀಷ್', 'ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ'],
  'kn-IN': ['kannada', 'kannad', 'कन्नड़', 'कन्नड', 'कन्नडमध्ये', 'ಕನ್ನಡ', 'ಕನ್ನಡದಲ್ಲಿ'],
  'mr-IN': ['marathi', 'मराठी', 'मराठीत', 'ಮರಾಠಿ', 'ಮರಾಠಿಯಲ್ಲಿ'],
};

/** Words that make a sentence a switch request ("…mein karo", "switch to …", "…ನಲ್ಲಿ ಮಾತಾಡು"). */
const SWITCH_CUES = [
  // en
  'switch', 'change', 'language', 'speak', 'talk', 'in', 'to', 'use', 'set',
  // hi (Roman)
  'mein', 'me', 'main', 'karo', 'kar do', 'kardo', 'bolo', 'baat', 'bhasha', 'sab kuch', 'badlo', 'chalao',
  // hi (Devanagari)
  'में', 'मे', 'करो', 'कर दो', 'बोलो', 'बात', 'भाषा', 'बदलो', 'सब कुछ',
  // mr
  'मध्ये', 'बोला', 'करा', 'बदला', 'भाषा',
  // kn
  'ಮಾತಾಡು', 'ಮಾತನಾಡಿ', 'ಮಾಡಿ', 'ಬದಲಿಸಿ', 'ಭಾಷೆ', 'ಗೆ',
];

function norm(s: string): string {
  return s.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * The language a short utterance asks the app to switch to, or null.
 * A bare language name ("Kannada", "मराठी") counts; longer sentences need a switch cue and
 * must not carry numbers (so "Sharma ji hindi teacher 2000 ka order" is not a switch).
 */
export function detectLanguageSwitch(text: string): AppLanguage | null {
  const t = norm(text);
  if (!t || /\d/.test(t)) return null;
  // Picking a side in Anuvaad ("grahak ki bhasha kannada") is not an app language switch.
  if (/(grahak|customer|meri|mera|my|anuvaad|translat|ग्राहक|ಗ್ರಾಹಕ|अनुवाद|ಅನುವಾದ|भाषांतर)/.test(t)) return null;
  const words = t.split(' ');
  if (words.length > 7) return null;
  let found: AppLanguage | null = null;
  for (const [code, names] of Object.entries(LANGUAGE_NAMES) as [AppLanguage, string[]][]) {
    if (names.some((n) => words.includes(n) || (/[^\x00-\x7F]/.test(n) && t.includes(n)))) {
      if (found && found !== code) return null; // two languages named: ambiguous, not a switch
      found = code;
    }
  }
  if (!found) return null;
  if (words.length <= 2) return found; // "Kannada", "Hindi please", "ಕನ್ನಡದಲ್ಲಿ"
  const hasCue = SWITCH_CUES.some((c) => (c.includes(' ') ? t.includes(c) : words.includes(c)) || (/[^\x00-\x7F]/.test(c) && t.includes(c)));
  return hasCue ? found : null;
}

export const APP_LANGUAGES = ['hi-IN', 'en-IN', 'kn-IN', 'mr-IN'] as const;
/** localStorage key for the owner's chosen language (survives a reload). */
export const LANG_STORAGE_KEY = 'zubaan.lang';
