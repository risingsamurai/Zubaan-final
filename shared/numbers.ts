// shared/numbers.ts — Parse Hindi, Hinglish, Marathi, Kannada & English numbers

/**
 * Hindi/Hinglish number words → value.
 * Covers ones, tens, hundreds, hazaar, lakh, special forms
 * (dedh, dhai, sava, paune).
 */
const HINDI_ONES: Record<string, number> = {
  // Basic
  'ek': 1, 'do': 2, 'teen': 3, 'char': 4, 'chaar': 4, 'paanch': 5,
  'chhe': 6, 'saat': 7, 'aath': 8, 'nau': 9, 'das': 10,
  'gyarah': 11, 'gyaarah': 11, 'barah': 12, 'baarah': 12, 'baara': 12, 'terah': 13, 'chaudah': 14, 'pandrah': 15,
  'solah': 16, 'satrah': 17, 'atharah': 18, 'unees': 19, 'bees': 20,
  'ikkees': 21, 'bais': 22, 'teis': 23, 'chaubees': 24, 'pachchees': 25,
  'chhabbees': 26, 'sattais': 27, 'atthaees': 28, 'untees': 29, 'tees': 30,
  'ikatees': 31, 'battees': 32, 'taintees': 33, 'chauntees': 34, 'paintees': 35,
  'chhattees': 36, 'saintees': 37, 'adtees': 38, 'untaalees': 39, 'chaalees': 40,
  'iktaalees': 41, 'bayaalees': 42, 'taintaalees': 43, 'chauvaalees': 44, 'paintaalees': 45,
  'chhiyaalees': 46, 'saintaalees': 47, 'adtaalees': 48, 'unchaas': 49, 'pachaas': 50,
  'saath': 60, 'sattar': 70, 'assi': 80, 'nabbe': 90,
  // Devanagari words
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5,
  'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50,
  'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
};

const HINDI_MULTIPLIERS: Record<string, number> = {
  'sau': 100, 'सौ': 100,
  'hazaar': 1000, 'hazar': 1000, 'hajar': 1000, 'हज़ार': 1000, 'हजार': 1000,
  'lakh': 100000, 'lac': 100000, 'लाख': 100000,
  'crore': 10000000, 'करोड़': 10000000,
};

/** Special Hindi fraction words */
const HINDI_SPECIALS: Record<string, { multiplier: number; factor: number }> = {
  // dedh = 1.5x the following multiplier
  'dedh': { multiplier: 1.5, factor: 0 },
  'डेढ़': { multiplier: 1.5, factor: 0 },
  // dhai = 2.5x
  'dhai': { multiplier: 2.5, factor: 0 },
  'ढाई': { multiplier: 2.5, factor: 0 },
  // sava = 1.25x
  'sava': { multiplier: 1.25, factor: 0 },
  'सवा': { multiplier: 1.25, factor: 0 },
  // paune = 0.75x
  'paune': { multiplier: 0.75, factor: 0 },
  'पौने': { multiplier: 0.75, factor: 0 },
};

/** English number words */
const ENGLISH_ONES: Record<string, number> = {
  'zero': 0, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
  'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
  'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15,
  'sixteen': 16, 'seventeen': 17, 'eighteen': 18, 'nineteen': 19, 'twenty': 20,
  'thirty': 30, 'forty': 40, 'fifty': 50, 'sixty': 60, 'seventy': 70,
  'eighty': 80, 'ninety': 90,
};

const ENGLISH_MULTIPLIERS: Record<string, number> = {
  'hundred': 100,
  'thousand': 1000,
  'lakh': 100000,
  'lac': 100000,
  'million': 1000000,
  'crore': 10000000,
};

/** Kannada basic numbers */
const KANNADA_ONES: Record<string, number> = {
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5,
  'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10,
  'ಇಪ್ಪತ್ತು': 20, 'ಮೂವತ್ತು': 30, 'ನಲವತ್ತು': 40, 'ಐವತ್ತು': 50,
  'ಅರವತ್ತು': 60, 'ಎಪ್ಪತ್ತು': 70, 'ಎಂಭತ್ತು': 80, 'ತೊಂಭತ್ತು': 90,
  'ನೂರು': 100, 'ಸಾವಿರ': 1000, 'ಲಕ್ಷ': 100000,
};

/** Marathi basic numbers (Devanagari script) */
const MARATHI_ONES: Record<string, number> = {
  'एक': 1, 'दोन': 2, 'तीन': 3, 'चार': 4, 'पाच': 5,
  'सहा': 6, 'सात': 7, 'आठ': 8, 'नऊ': 9, 'दहा': 10,
  'वीस': 20, 'तीस': 30, 'चाळीस': 40, 'पन्नास': 50,
  'साठ': 60, 'सत्तर': 70, 'ऐंशी': 80, 'नव्वद': 90,
  'शंभर': 100, 'हजार': 1000, 'लाख': 100000,
};

/**
 * Parse a single numeric token from text (₹2000, 2,000, 2k, digits).
 */
function parseDigitToken(token: string): number | null {
  // Remove ₹ prefix and commas
  let cleaned = token.replace(/^₹/, '').replace(/,/g, '');

  // Handle "k" suffix (2k = 2000)
  if (/^\d+(\.\d+)?k$/i.test(cleaned)) {
    return parseFloat(cleaned.replace(/k$/i, '')) * 1000;
  }

  const num = parseFloat(cleaned);
  if (!isNaN(num) && isFinite(num)) return num;
  return null;
}

/**
 * Parse Hindi/Hinglish number words from an array of tokens.
 * Returns [value, tokensConsumed] or null.
 *
 * Handles: "do hazaar paanch sau" = 2500,
 *          "dedh hazaar" = 1500, "dhai hazaar" = 2500,
 *          "sava do sau" = 225, "paune teen sau" = 275,
 *          "ek lakh" = 100000
 */
function parseHindiWords(tokens: string[], startIdx: number): [number, number] | null {
  let i = startIdx;
  if (i >= tokens.length) return null;

  let total = 0;
  let current = 0;
  let consumed = 0;
  let foundAny = false;

  // Check for special prefix (dedh, dhai, sava, paune)
  const special = HINDI_SPECIALS[tokens[i]];
  if (special) {
    i++;
    consumed++;
    // Next token should be a multiplier
    if (i < tokens.length) {
      const mult = HINDI_MULTIPLIERS[tokens[i]];
      if (mult !== undefined) {
        total = special.multiplier * mult;
        consumed++;
        return [total, consumed];
      }
      // "sava do sau" = sava * (do * sau) = 1.25 * 200 = 250... no.
      // Actually "sava do sau" = 225. sava means +1/4 of the base.
      // "sava do sau" = 200 + 50 = 250? No. sava do sau = 2.25 * 100 = 225.
      // Let's handle: sava + number + multiplier
      const num = HINDI_ONES[tokens[i]];
      if (num !== undefined && i + 1 < tokens.length) {
        const mult2 = HINDI_MULTIPLIERS[tokens[i + 1]];
        if (mult2 !== undefined) {
          // "sava do sau" = (do + 0.25*do) * sau? No.
          // Actually: sava X sau = (X + 0.25) * sau
          // sava do sau = 2.25 * 100 = 225
          // paune teen sau = 2.75 * 100 = 275
          total = special.multiplier * num * (mult2 / (num > 0 ? 1 : 1));
          // Wait, let me think again:
          // sava do sau: sava means "one quarter more". So it's (2 + 0.25) * 100 = 225? No.
          // Actually "sava" means 1.25x the following unit.
          // "sava do sau" = sava * (do sau) = 1.25 * 200 = 250? But the spec says 225.
          // The spec says: "sava do sau" (225). This means sava = +1/4 of the multiplier unit.
          // So "sava do sau" = 2 sau + 1/4 sau = 200 + 25 = 225.
          // Similarly "paune teen sau" = 3 sau - 1/4 sau = 300 - 25 = 275.
          // So the formula is: (num ± fraction) * multiplier_unit
          // sava: num - 1 + 1.25 = num + 0.25? No.
          // Let me reconsider. "sava" in Hindi math:
          // sava ek = 1.25 (one and a quarter)
          // sava do = 2.25? No, actually sava ek sau = 125, sava do sau = 225
          // So sava X sau = (X - 1 + 1.25) * sau = (X + 0.25) * sau? No.
          // sava ek = 1.25. sava do = 2.25? That would make sava do sau = 225. Yes!
          // paune: paune ek = 0.75, paune do = 1.75, paune teen = 2.75
          // So paune teen sau = 2.75 * 100 = 275. Yes!
          // dedh = 1.5 (only used alone with multiplier: dedh hazaar = 1500)
          // dhai = 2.5 (only used alone with multiplier: dhai hazaar = 2500)

          // For sava/paune with a number:
          // sava X = X + 0.25 when X >= 1
          // paune X = X - 0.25 when X >= 1
          if (tokens[startIdx] === 'sava' || tokens[startIdx] === 'सवा') {
            total = (num + 0.25) * mult2;
          } else if (tokens[startIdx] === 'paune' || tokens[startIdx] === 'पौने') {
            total = (num - 0.25) * mult2;
          }
          consumed += 2;
          return [total, consumed];
        }
      }
    }
    // Special without a following multiplier — not valid
    return null;
  }

  // Standard number parsing
  while (i < tokens.length) {
    const token = tokens[i];

    // Check for a digit token inline
    const digitVal = parseDigitToken(token);
    if (digitVal !== null && /^\d/.test(token)) {
      // But only if we haven't started word-based parsing
      if (!foundAny) {
        current = digitVal;
        foundAny = true;
        consumed++;
        i++;
        // Check if followed by a multiplier
        if (i < tokens.length) {
          const mult = HINDI_MULTIPLIERS[tokens[i]];
          if (mult !== undefined) {
            total += current * mult;
            current = 0;
            consumed++;
            i++;
            continue;
          }
        }
        total += current;
        current = 0;
        break;
      }
      break;
    }

    // Hindi/English ones
    const val = HINDI_ONES[token] ?? ENGLISH_ONES[token];
    if (val !== undefined) {
      current += val;
      foundAny = true;
      consumed++;
      i++;
      continue;
    }

    // Multiplier
    const mult = HINDI_MULTIPLIERS[token] ?? ENGLISH_MULTIPLIERS[token];
    if (mult !== undefined && foundAny) {
      if (current === 0) current = 1; // "hazaar" alone = 1000
      total += current * mult;
      current = 0;
      consumed++;
      i++;
      continue;
    }

    // "rupaye" / "rs" — skip but don't break
    if (token === 'rupaye' || token === 'rupees' || token === 'rs' || token === 'रुपये' || token === 'रुपए') {
      consumed++;
      i++;
      continue;
    }

    // "ka" / "ke" / "ki" — contextual, break
    break;
  }

  if (!foundAny) return null;
  total += current;
  return total > 0 ? [total, consumed] : null;
}

/**
 * Extract all numbers from a normalized text string.
 * Returns an array of { value, start, end, raw } objects.
 */
export interface ParsedNumber {
  value: number;
  startWord: number;
  endWord: number;
  raw: string;
}

export function parseNumbers(text: string): ParsedNumber[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const results: ParsedNumber[] = [];
  let i = 0;

  while (i < tokens.length) {
    // Try digit token first (₹2000, 2,000, 2k)
    const digitVal = parseDigitToken(tokens[i]);
    if (digitVal !== null && /^[₹\d]/.test(tokens[i])) {
      // Check if next token is a multiplier
      let finalVal = digitVal;
      let endIdx = i;
      if (i + 1 < tokens.length) {
        const mult = HINDI_MULTIPLIERS[tokens[i + 1]] ?? ENGLISH_MULTIPLIERS[tokens[i + 1]];
        if (mult !== undefined && digitVal < mult) {
          finalVal = digitVal * mult;
          endIdx = i + 1;
        }
        // Also check for 'k' — already handled in parseDigitToken
      }
      results.push({
        value: finalVal,
        startWord: i,
        endWord: endIdx,
        raw: tokens.slice(i, endIdx + 1).join(' '),
      });
      i = endIdx + 1;
      continue;
    }

    // Try Hindi/English word number
    const hindiResult = parseHindiWords(tokens, i);
    if (hindiResult) {
      const [value, consumed] = hindiResult;
      results.push({
        value,
        startWord: i,
        endWord: i + consumed - 1,
        raw: tokens.slice(i, i + consumed).join(' '),
      });
      i += consumed;
      continue;
    }

    // Try Kannada
    if (KANNADA_ONES[tokens[i]] !== undefined) {
      let val = KANNADA_ONES[tokens[i]];
      let end = i;
      // Simple Kannada: combine if next is a multiplier-level number
      if (i + 1 < tokens.length && KANNADA_ONES[tokens[i + 1]] !== undefined) {
        const next = KANNADA_ONES[tokens[i + 1]];
        if (val < next) {
          val = val * next;
          end = i + 1;
        }
      }
      results.push({ value: val, startWord: i, endWord: end, raw: tokens.slice(i, end + 1).join(' ') });
      i = end + 1;
      continue;
    }

    // Try Marathi
    if (MARATHI_ONES[tokens[i]] !== undefined) {
      let val = MARATHI_ONES[tokens[i]];
      let end = i;
      if (i + 1 < tokens.length && MARATHI_ONES[tokens[i + 1]] !== undefined) {
        const next = MARATHI_ONES[tokens[i + 1]];
        if (val < next) {
          val = val * next;
          end = i + 1;
        }
      }
      results.push({ value: val, startWord: i, endWord: end, raw: tokens.slice(i, end + 1).join(' ') });
      i = end + 1;
      continue;
    }

    i++;
  }

  return results;
}

/**
 * Extract the first number from text. Convenience wrapper.
 */
export function extractNumber(text: string): number | null {
  const nums = parseNumbers(text);
  return nums.length > 0 ? nums[0].value : null;
}

/**
 * Convert a number to Hindi words for spoken output.
 * e.g., 2500 → "दो हज़ार पाँच सौ रुपये"
 */
export function numberToHindiWords(n: number): string {
  if (n === 0) return 'शून्य रुपये';

  const hindiDigitWords = ['', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'];
  const parts: string[] = [];

  if (n >= 100000) {
    const lakhs = Math.floor(n / 100000);
    parts.push(`${hindiDigitWords[lakhs] || lakhs} लाख`);
    n %= 100000;
  }

  if (n >= 1000) {
    const thousands = Math.floor(n / 1000);
    parts.push(`${hindiDigitWords[thousands] || thousands} हज़ार`);
    n %= 1000;
  }

  if (n >= 100) {
    const hundreds = Math.floor(n / 100);
    parts.push(`${hindiDigitWords[hundreds] || hundreds} सौ`);
    n %= 100;
  }

  if (n > 0) {
    if (n <= 9) {
      parts.push(hindiDigitWords[n]);
    } else {
      parts.push(String(n));
    }
  }

  return parts.join(' ') + ' रुपये';
}

export function numberToWords(n: number, lang = 'hi-IN'): string {
  if (lang.startsWith('kn')) {
    if (n === 0) return 'ಸೊನ್ನೆ ರೂಪಾಯಿ';
    const knDigits = ['', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು'];
    const parts: string[] = [];
    if (n >= 100000) {
      const lakhs = Math.floor(n / 100000);
      parts.push(`${knDigits[lakhs] || lakhs} ಲಕ್ಷ`);
      n %= 100000;
    }
    if (n >= 1000) {
      const thousands = Math.floor(n / 1000);
      parts.push(`${knDigits[thousands] || thousands} ಸಾವಿರ`);
      n %= 1000;
    }
    if (n >= 100) {
      const hundreds = Math.floor(n / 100);
      parts.push(`${knDigits[hundreds] || hundreds} ನೂರು`);
      n %= 100;
    }
    if (n > 0) {
      if (n <= 9) parts.push(knDigits[n]);
      else parts.push(String(n));
    }
    return parts.join(' ') + ' ರೂಪಾಯಿ';
  }

  if (lang.startsWith('mr')) {
    if (n === 0) return 'शून्य रुपये';
    const mrDigits = ['', 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ'];
    const parts: string[] = [];
    if (n >= 100000) {
      const lakhs = Math.floor(n / 100000);
      parts.push(`${mrDigits[lakhs] || lakhs} लाख`);
      n %= 100000;
    }
    if (n >= 1000) {
      const thousands = Math.floor(n / 1000);
      parts.push(`${mrDigits[thousands] || thousands} हजार`);
      n %= 1000;
    }
    if (n >= 100) {
      const hundreds = Math.floor(n / 100);
      parts.push(`${mrDigits[hundreds] || hundreds} शे`);
      n %= 100;
    }
    if (n > 0) {
      if (n <= 9) parts.push(mrDigits[n]);
      else parts.push(String(n));
    }
    return parts.join(' ') + ' रुपये';
  }

  if (lang.startsWith('en')) {
    if (n === 0) return 'zero rupees';
    const enDigits = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const parts: string[] = [];
    if (n >= 100000) {
      const lakhs = Math.floor(n / 100000);
      parts.push(`${enDigits[lakhs] || lakhs} lakh`);
      n %= 100000;
    }
    if (n >= 1000) {
      const thousands = Math.floor(n / 1000);
      parts.push(`${enDigits[thousands] || thousands} thousand`);
      n %= 1000;
    }
    if (n >= 100) {
      const hundreds = Math.floor(n / 100);
      parts.push(`${enDigits[hundreds] || hundreds} hundred`);
      n %= 100;
    }
    if (n > 0) {
      if (n <= 9) parts.push(enDigits[n]);
      else parts.push(String(n));
    }
    return parts.join(' ') + ' rupees';
  }

  return numberToHindiWords(n);
}

export { parseHindiWords, parseDigitToken, HINDI_ONES, HINDI_MULTIPLIERS, HINDI_SPECIALS };
