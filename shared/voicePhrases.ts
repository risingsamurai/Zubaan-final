// shared/voicePhrases.ts — core voice commands in en, hi (Roman + Devanagari), kn and mr.
// Each phrase maps to ONE canonical command that the existing flows already handle
// ("haan" -> the same confirmation flow, "peeche jao" -> back, …). Only whole utterances match,
// so "haan" inside a longer sentence is never taken as a yes.

export type CoreCommand =
  | 'haan' | 'nahi' | 'peeche jao' | 'home' | 'neeche' | 'upar' | 'sabse upar'
  | 'agla' | 'pichla' | 'madad' | 'madad band karo' | 'band karo';

export const CORE_PHRASES: Record<CoreCommand, { en: string[]; hi: string[]; kn: string[]; mr: string[] }> = {
  'haan': { en: ['yes', 'yes please', 'confirm'], hi: ['haan', 'haan ji', 'हाँ', 'हां', 'हाँ जी'], kn: ['ಹೌದು', 'ಸರಿ', 'ಹೌದು ಸರಿ', 'ಆಯ್ತು'], mr: ['होय', 'हो', 'बरोबर', 'होय बरोबर'] },
  'nahi': { en: ['no', 'cancel'], hi: ['nahi', 'nahin', 'नहीं', 'नही'], kn: ['ಇಲ್ಲ', 'ಬೇಡ'], mr: ['नाही', 'नको'] },
  'peeche jao': { en: ['back', 'go back'], hi: ['peeche jao', 'wapas', 'पीछे जाओ', 'वापस'], kn: ['ಹಿಂದೆ', 'ಹಿಂದೆ ಹೋಗಿ', 'ಹಿಂದಕ್ಕೆ'], mr: ['मागे', 'मागे जा', 'परत जा'] },
  'home': { en: ['home', 'go home'], hi: ['home', 'ghar', 'होम'], kn: ['ಮುಖಪುಟ', 'ಹೋಮ್', 'ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ'], mr: ['मुख्य पान', 'मुख्यपृष्ठ', 'होम वर जा'] },
  'neeche': { en: ['scroll down', 'down'], hi: ['neeche', 'नीचे'], kn: ['ಕೆಳಗೆ', 'ಕೆಳಗೆ ಹೋಗಿ'], mr: ['खाली', 'खाली जा'] },
  'upar': { en: ['scroll up', 'up'], hi: ['upar', 'ऊपर'], kn: ['ಮೇಲೆ', 'ಮೇಲೆ ಹೋಗಿ'], mr: ['वर', 'वर जा'] },
  'sabse upar': { en: ['scroll to top', 'top'], hi: ['sabse upar', 'सबसे ऊपर'], kn: ['ಎಲ್ಲಕ್ಕಿಂತ ಮೇಲೆ', 'ಮೇಲ್ಭಾಗಕ್ಕೆ'], mr: ['सर्वात वर'] },
  'agla': { en: ['next', 'next order'], hi: ['agla', 'agla order', 'अगला'], kn: ['ಮುಂದಿನದು', 'ಮುಂದೆ', 'ಮುಂದಿನ ಆರ್ಡರ್'], mr: ['पुढचा', 'पुढे', 'पुढची ऑर्डर'] },
  'pichla': { en: ['previous', 'previous order'], hi: ['pichla', 'pichla order', 'पिछला'], kn: ['ಹಿಂದಿನದು', 'ಹಿಂದಿನ ಆರ್ಡರ್'], mr: ['मागचा', 'मागील', 'मागची ऑर्डर'] },
  'madad': { en: ['help', 'what is this'], hi: ['madad', 'yeh kya hai', 'मदद', 'यह क्या है'], kn: ['ಸಹಾಯ', 'ಇದು ಏನು'], mr: ['मदत', 'हे काय आहे'] },
  'madad band karo': { en: ['close help'], hi: ['madad band karo', 'help band karo', 'मदद बंद करो'], kn: ['ಸಹಾಯ ಮುಚ್ಚಿ'], mr: ['मदत बंद करा'] },
  'band karo': { en: ['stop'], hi: ['band karo', 'ruko', 'बंद करो', 'रुको'], kn: ['ನಿಲ್ಲಿ', 'ನಿಲ್ಲಿಸಿ'], mr: ['थांबा', 'बंद करा'] },
};

function norm(s: string): string {
  return s.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
}

const LOOKUP = new Map<string, CoreCommand>();
for (const [cmd, byLang] of Object.entries(CORE_PHRASES) as [CoreCommand, Record<string, string[]>][]) {
  for (const list of Object.values(byLang)) for (const p of list) LOOKUP.set(norm(p), cmd);
}

/** The canonical command for a whole-utterance core phrase in any of the four languages, or null. */
export function canonicalCommand(text: string): CoreCommand | null {
  return LOOKUP.get(norm(text)) ?? null;
}

/**
 * Phrases for opening a module in each language. "<module> kholo" (hi), "open <module>" (en),
 * "<module> ತೆರೆಯಿರಿ" (kn), "<module> उघडा" (mr) — module names stay as spoken.
 */
export const OPEN_VERBS = { en: ['open'], hi: ['kholo', 'kholiye', 'खोलो', 'खोलिए'], kn: ['ತೆರೆಯಿರಿ', 'ತೆರೆ'], mr: ['उघडा', 'उघड'] };
