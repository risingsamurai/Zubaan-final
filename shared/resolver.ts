// shared/resolver.ts — Fuzzy module resolver for voice navigation
// Implements transliteration, phonetic normalization, Levenshtein matching and functional keyword mapping.

import { MODULE_REGISTRY, type ModuleDefinition } from './modules.js';

/** Transliteration map for Devanagari to Latin characters */
const DEVANAGARI_TO_LATIN: Record<string, string> = {
  'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', '्': '',
  'ं': 'n', 'ँ': 'n', 'ः': 'h', '़': '',
};

/** Common navigation verbs across Hindi, Hinglish, and English */
const NAV_VERBS = [
  'kholiye', 'kholo', 'khol do', 'kholna hai', 'open', 'open karo',
  'dikhao', 'dikha do', 'show', 'display', 'view',
  'pe jao', 'mein jao', 'jao', 'go to', 'go', 'chalo', 'pe chalo', 'le chalo', 'navigate',
  'खोलो', 'खोलिए', 'खोल दो', 'दिखाओ', 'दिखा दो', 'जाओ', 'पे जाओ', 'में जाओ', 'चलो', 'ले चलो',
  'pe', 'mein', 'par', 'to',
];

export function transliterateDevanagari(text: string): string {
  let out = '';
  // Normalize composed nukta characters first
  const normalized = text
    .replace(/ज़/g, 'z')
    .replace(/फ़/g, 'f')
    .replace(/ग़/g, 'g')
    .replace(/ख़/g, 'kh')
    .replace(/ड़/g, 'd')
    .replace(/ढ़/g, 'dh');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    out += DEVANAGARI_TO_LATIN[ch] ?? ch;
  }
  return out;
}

/**
 * Phonetic normalization:
 * - lowercase
 * - transliterate Devanagari to Latin
 * - remove spaces and punctuation
 * - collapse repeated vowels (aa->a, ee->i, oo->u)
 * - homophone substitutions (site -> sight, chen -> chain, etc.)
 */
export function toPhoneticKey(text: string): string {
  let key = transliterateDevanagari(text.toLowerCase());
  // Remove all non-alphanumeric
  key = key.replace(/[^a-z0-9]/g, '');

  // Homophone & phonetic alignments
  key = key
    .replace(/site/g, 'sight')
    .replace(/chen/g, 'chain')
    .replace(/chain/g, 'chen')
    .replace(/promis/g, 'promise')
    .replace(/ladger/g, 'ledger')
    .replace(/ledgr/g, 'ledger')
    .replace(/fute?ur/g, 'future')
    .replace(/fyuch/g, 'future')
    .replace(/visual/g, 'visu')
    .replace(/vizual/g, 'visu')
    .replace(/vizu/g, 'visu')
    .replace(/sarvis/g, 'service')
    .replace(/servis/g, 'service')
    .replace(/dispyut/g, 'dispute')
    .replace(/tvin/g, 'twin')
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/z/g, 's');

  // Collapse repeated characters
  key = key.replace(/([aeiou])\1+/g, '$1');

  return key;
}

/** Compute Levenshtein distance between two strings */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

export interface ModuleMatchResult {
  module: ModuleDefinition;
  score: number; // 0..1 (1.0 = exact)
  matchType: 'exact-alias' | 'spaceless' | 'fuzzy' | 'keyword';
}

/**
 * Strips navigation verbs and prepositions from text to isolate target module name.
 */
export function stripNavVerbs(text: string): string {
  let cleaned = text.trim();
  // Sort verbs longest first
  const sortedVerbs = [...NAV_VERBS].sort((a, b) => b.length - a.length);
  for (const verb of sortedVerbs) {
    const regex = new RegExp(`(^|\\s)${escapeRegExp(verb)}(\\s|$)`, 'gi');
    cleaned = cleaned.replace(regex, ' ').trim();
  }
  return cleaned;
}

function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Fuzzy resolve user text to a module in the registry.
 */
export function resolveModule(text: string): {
  matched: ModuleDefinition | null;
  confidence: number;
  ambiguous?: [ModuleDefinition, ModuleDefinition];
} {
  const stripped = stripNavVerbs(text);
  const rawLower = text.toLowerCase().trim();
  const strippedLower = stripped.toLowerCase().trim();
  const strippedSpaceless = strippedLower.replace(/[^a-z0-9]/g, '');
  const strippedPhonetic = toPhoneticKey(stripped);

  const candidates: ModuleMatchResult[] = [];

  for (const mod of MODULE_REGISTRY) {
    // 1. Exact alias match
    for (const alias of mod.aliases) {
      const aliasLower = alias.toLowerCase();
      const aliasSpaceless = aliasLower.replace(/[^a-z0-9]/g, '');

      if (rawLower === aliasLower || strippedLower === aliasLower) {
        return { matched: mod, confidence: 1.0 };
      }

      // Check if raw text contains alias with word boundaries or exact phrase
      if (rawLower.includes(aliasLower) && aliasLower.length >= 4) {
        const coverage = aliasLower.length / Math.max(1, strippedLower.length);
        const score = 0.88 + 0.1 * Math.min(1, coverage);
        candidates.push({ module: mod, score, matchType: 'exact-alias' });
      }

      // 2. Spaceless equality
      if (strippedSpaceless && aliasSpaceless && strippedSpaceless === aliasSpaceless) {
        return { matched: mod, confidence: 0.98 };
      }
      if (aliasSpaceless.length >= 5 && rawLower.replace(/[^a-z0-9]/g, '').includes(aliasSpaceless)) {
        candidates.push({ module: mod, score: 0.92, matchType: 'spaceless' });
      }

      // 3. Levenshtein fuzzy distance on phonetic keys
      const aliasPhonetic = toPhoneticKey(alias);
      if (strippedPhonetic.length >= 3 && aliasPhonetic.length >= 3) {
        const dist = levenshteinDistance(strippedPhonetic, aliasPhonetic);
        const maxDist = Math.max(strippedPhonetic.length, aliasPhonetic.length) > 10 ? 3 : 2;
        if (dist <= maxDist) {
          const sim = 1 - dist / Math.max(strippedPhonetic.length, aliasPhonetic.length);
          candidates.push({ module: mod, score: Math.max(0.75, sim), matchType: 'fuzzy' });
        }
      }
    }

    // 4. Functional keywords match
    for (const kw of mod.functionalKeywords) {
      const kwLower = kw.toLowerCase();
      if (rawLower.includes(kwLower)) {
        const isMultiWord = kwLower.includes(' ');
        // Specific longer/multi-word phrases score higher than single generic words
        const kwScore = isMultiWord
          ? 0.91 + Math.min(0.06, kwLower.length * 0.005)
          : 0.78 + Math.min(0.06, kwLower.length * 0.005);
        candidates.push({ module: mod, score: kwScore, matchType: 'keyword' });
      }
    }
  }

  if (candidates.length === 0) {
    return { matched: null, confidence: 0 };
  }

  // Sort candidates by score descending
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  // Check ambiguity: if top two are different modules and scores are within 0.05
  if (candidates.length > 1) {
    const second = candidates.find((c) => c.module.id !== best.module.id);
    if (second && Math.abs(best.score - second.score) < 0.05 && best.score < 0.9) {
      return {
        matched: best.module,
        confidence: best.score,
        ambiguous: [best.module, second.module],
      };
    }
  }

  return { matched: best.module, confidence: best.score };
}
