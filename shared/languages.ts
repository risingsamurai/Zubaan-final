// shared/languages.ts — 22 Official Scheduled Languages of India & Capability Registry

export type ScriptDirection = 'ltr' | 'rtl';

export type DigitSystem =
  | 'ascii'
  | 'devanagari'
  | 'kannada'
  | 'bengali'
  | 'gurmukhi'
  | 'gujarati'
  | 'odia'
  | 'tamil'
  | 'telugu'
  | 'malayalam'
  | 'perso-arabic';

export interface LanguageCapabilities {
  stt: boolean;         // Speech-to-text recognition capability (browser or cloud)
  tts: boolean;         // Text-to-speech audio synthesis capability
  uiPack: boolean;      // Localized UI strings pack exists
  numberWords: boolean; // Number word parser available (e.g. 'do hazaar' -> 2000)
  verified: boolean;    // Human-reviewed (true) or automated/unverified (false)
}

export interface LanguageInfo {
  code: string;              // ISO 639-1 / 639-3 code (e.g. 'hi', 'kn', 'bn')
  locale: string;            // Default BCP-47 locale tag (e.g. 'hi-IN', 'kn-IN')
  name: string;              // English display name
  nativeName: string;        // Native script display name
  script: string;            // Primary script name
  direction: ScriptDirection;// Text direction: 'ltr' or 'rtl'
  digitSystem: DigitSystem;  // Digit system
  capabilities: LanguageCapabilities;
}

export type BrainMode = 'ai' | 'classic' | 'auto';

/**
 * 22 Official Scheduled Languages of India (Eighth Schedule of the Constitution)
 */
export const INDIAN_LANGUAGES: LanguageInfo[] = [
  {
    code: 'as',
    locale: 'as-IN',
    name: 'Assamese',
    nativeName: 'অসমীয়া',
    script: 'Bengali-Assamese',
    direction: 'ltr',
    digitSystem: 'bengali',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'bn',
    locale: 'bn-IN',
    name: 'Bengali',
    nativeName: 'বাংলা',
    script: 'Bengali',
    direction: 'ltr',
    digitSystem: 'bengali',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'brx',
    locale: 'brx-IN',
    name: 'Bodo',
    nativeName: 'बड़ो',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'doi',
    locale: 'doi-IN',
    name: 'Dogri',
    nativeName: 'डोगरी',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'gu',
    locale: 'gu-IN',
    name: 'Gujarati',
    nativeName: 'ગુજરાતી',
    script: 'Gujarati',
    direction: 'ltr',
    digitSystem: 'gujarati',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'hi',
    locale: 'hi-IN',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: true, tts: true, uiPack: true, numberWords: true, verified: true },
  },
  {
    code: 'kn',
    locale: 'kn-IN',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    script: 'Kannada',
    direction: 'ltr',
    digitSystem: 'kannada',
    capabilities: { stt: true, tts: true, uiPack: true, numberWords: true, verified: true },
  },
  {
    code: 'ks',
    locale: 'ks-IN',
    name: 'Kashmiri',
    nativeName: 'कॉशुर / کٲشُر',
    script: 'Perso-Arabic',
    direction: 'rtl',
    digitSystem: 'perso-arabic',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'kok',
    locale: 'kok-IN',
    name: 'Konkani',
    nativeName: 'कोंकणी',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'mai',
    locale: 'mai-IN',
    name: 'Maithili',
    nativeName: 'मैथिली',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'ml',
    locale: 'ml-IN',
    name: 'Malayalam',
    nativeName: 'മലയാളം',
    script: 'Malayalam',
    direction: 'ltr',
    digitSystem: 'malayalam',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'mni',
    locale: 'mni-IN',
    name: 'Manipuri (Meitei)',
    nativeName: 'মৈতৈলোন্',
    script: 'Meetei Mayek / Bengali',
    direction: 'ltr',
    digitSystem: 'bengali',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'mr',
    locale: 'mr-IN',
    name: 'Marathi',
    nativeName: 'मराठी',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: true, tts: true, uiPack: true, numberWords: true, verified: true },
  },
  {
    code: 'ne',
    locale: 'ne-NP',
    name: 'Nepali',
    nativeName: 'नेपाली',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'or',
    locale: 'or-IN',
    name: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    script: 'Odia',
    direction: 'ltr',
    digitSystem: 'odia',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'pa',
    locale: 'pa-IN',
    name: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    script: 'Gurmukhi',
    direction: 'ltr',
    digitSystem: 'gurmukhi',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'sa',
    locale: 'sa-IN',
    name: 'Sanskrit',
    nativeName: 'संस्कृतम्',
    script: 'Devanagari',
    direction: 'ltr',
    digitSystem: 'devanagari',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'sat',
    locale: 'sat-IN',
    name: 'Santali',
    nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ',
    script: 'Ol Chiki',
    direction: 'ltr',
    digitSystem: 'ascii',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'sd',
    locale: 'sd-IN',
    name: 'Sindhi',
    nativeName: 'سنڌي / सिन्धी',
    script: 'Perso-Arabic / Devanagari',
    direction: 'rtl',
    digitSystem: 'perso-arabic',
    capabilities: { stt: false, tts: false, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'ta',
    locale: 'ta-IN',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    script: 'Tamil',
    direction: 'ltr',
    digitSystem: 'tamil',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'te',
    locale: 'te-IN',
    name: 'Telugu',
    nativeName: 'తెలుగు',
    script: 'Telugu',
    direction: 'ltr',
    digitSystem: 'telugu',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  {
    code: 'ur',
    locale: 'ur-IN',
    name: 'Urdu',
    nativeName: 'اردو',
    script: 'Perso-Arabic',
    direction: 'rtl',
    digitSystem: 'perso-arabic',
    capabilities: { stt: true, tts: true, uiPack: false, numberWords: false, verified: false },
  },
  // English (Associate official language of India)
  {
    code: 'en',
    locale: 'en-IN',
    name: 'English (India)',
    nativeName: 'English',
    script: 'Latin',
    direction: 'ltr',
    digitSystem: 'ascii',
    capabilities: { stt: true, tts: true, uiPack: true, numberWords: true, verified: true },
  },
];

const LANGUAGE_MAP = new Map<string, LanguageInfo>();
for (const lang of INDIAN_LANGUAGES) {
  LANGUAGE_MAP.set(lang.code.toLowerCase(), lang);
  LANGUAGE_MAP.set(lang.locale.toLowerCase(), lang);
}

/**
 * Resolve a language code or locale string to LanguageInfo.
 * E.g. 'hi', 'hi-IN', 'Hindi', 'हिन्दी' -> Hindi LanguageInfo
 */
export function getLanguage(codeOrLocale?: string | null): LanguageInfo | undefined {
  if (!codeOrLocale) return undefined;
  const clean = codeOrLocale.toLowerCase().trim();
  const direct = LANGUAGE_MAP.get(clean);
  if (direct) return direct;

  // Search by code prefix (e.g. 'hi-XX' -> 'hi')
  const prefix = clean.split('-')[0];
  const byPrefix = LANGUAGE_MAP.get(prefix);
  if (byPrefix) return byPrefix;

  // Search by English name or native name
  return INDIAN_LANGUAGES.find(
    (l) => l.name.toLowerCase() === clean || l.nativeName.toLowerCase() === clean
  );
}

/**
 * Check if a language uses right-to-left layout (Urdu, Kashmiri, Sindhi in Perso-Arabic script)
 */
export function isRTL(codeOrLocale?: string | null): boolean {
  const lang = getLanguage(codeOrLocale);
  return lang ? lang.direction === 'rtl' : false;
}

/**
 * Get all 22 scheduled Indian languages (plus Indian English)
 */
export function getAllLanguages(): LanguageInfo[] {
  return [...INDIAN_LANGUAGES];
}
