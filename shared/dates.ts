// shared/dates.ts — Parse Hindi, Hinglish and English date expressions
// All dates resolve to Asia/Kolkata timezone

export interface ParsedDate {
  date: string; // ISO date YYYY-MM-DD
  raw: string;  // Original matched text
  type: 'delivery' | 'payment' | 'general';
}

/**
 * Get "today" in IST. Accepts an optional reference for testing.
 */
function getToday(reference?: Date): Date {
  const ref = reference ?? new Date();
  // Convert to IST by creating a date string in that timezone
  const istString = ref.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const ist = new Date(istString);
  // Return date-only (midnight)
  return new Date(ist.getFullYear(), ist.getMonth(), ist.getDate());
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, n: number): Date {
  const result = new Date(d);
  result.setDate(result.getDate() + n);
  return result;
}

/** Day-of-week map */
const DAY_MAP: Record<string, number> = {
  'sunday': 0, 'sun': 0, 'ravivaar': 0, 'रविवार': 0,
  'monday': 1, 'mon': 1, 'somvaar': 1, 'सोमवार': 1,
  'tuesday': 2, 'tue': 2, 'mangalvaar': 2, 'मंगलवार': 2,
  'wednesday': 3, 'wed': 3, 'budhvaar': 3, 'बुधवार': 3,
  'thursday': 4, 'thu': 4, 'guruvaar': 4, 'brihaspativaar': 4, 'गुरुवार': 4,
  'friday': 5, 'fri': 5, 'shukravaar': 5, 'शुक्रवार': 5,
  'saturday': 6, 'sat': 6, 'shanivaar': 6, 'शनिवार': 6,
};

/**
 * Find the next occurrence of a given weekday (0=Sun..6=Sat).
 * If today is that day, returns next week's.
 */
function nextWeekday(dayOfWeek: number, ref: Date): Date {
  const current = ref.getDay();
  let diff = dayOfWeek - current;
  if (diff <= 0) diff += 7;
  return addDays(ref, diff);
}

/**
 * Parse date expressions from normalized text.
 * Returns all found dates.
 */
export function parseDates(text: string, reference?: Date): ParsedDate[] {
  const today = getToday(reference);
  const results: ParsedDate[] = [];
  const lower = text.toLowerCase();

  // Determine if this is delivery or payment context
  const isPayment = /pay|paisa|payment|पेमेंट|पैसा|भुगतान/.test(lower);
  const isDelivery = /deliver|delivery|डिलीवरी/.test(lower);
  const dateType: ParsedDate['type'] = isPayment ? 'payment' : isDelivery ? 'delivery' : 'general';

  // "aaj" / "today" / "आज"
  if (/\b(aaj|today|आज)\b/.test(lower)) {
    results.push({ date: formatDate(today), raw: 'aaj', type: dateType });
  }

  // "kal" / "tomorrow" / "कल"
  // Note: "kal" in Hindi can mean yesterday or tomorrow. In business context (delivery/payment),
  // we default to tomorrow. Assumption recorded.
  if (/\b(kal|tomorrow|कल)\b/.test(lower)) {
    results.push({ date: formatDate(addDays(today, 1)), raw: 'kal', type: dateType });
  }

  // "parso" / "day after tomorrow" / "परसों"
  if (/\b(parso|parson|परसों|day after tomorrow)\b/.test(lower)) {
    results.push({ date: formatDate(addDays(today, 2)), raw: 'parso', type: dateType });
  }

  // "N din baad" / "N din ke baad" / "N दिन के बाद" / "N days"
  const WORD_NUMBERS: Record<string, string> = {
    ek: '1', do: '2', teen: '3', chaar: '4', char: '4', paanch: '5', panch: '5',
    chhe: '6', saat: '7', aath: '8', nau: '9', das: '10',
    एक: '1', दो: '2', तीन: '3', चार: '4', पाँच: '5', पांच: '5',
    छह: '6', सात: '7', आठ: '8', नौ: '9', दस: '10',
  };
  const preprocessed = lower.replace(/\b(ek|do|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das|एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस)\s+(?=din|दिन|days?)/gi, (m) => WORD_NUMBERS[m.trim().toLowerCase()] + ' ');

  const dinPattern = /(\d+)\s*(?:din|दिन|days?)\s*(?:ke\s*)?(?:baad|बाद|later|after)?/;
  const dinMatch = preprocessed.match(dinPattern);
  if (dinMatch) {
    const days = parseInt(dinMatch[1], 10);
    if (days > 0 && days < 365) {
      results.push({ date: formatDate(addDays(today, days)), raw: dinMatch[0], type: dateType });
    }
  }

  // "next Friday" / "Friday tak" / weekday names
  for (const [name, dayIdx] of Object.entries(DAY_MAP)) {
    const weekdayPattern = new RegExp(`\\b(?:next\\s+|agle\\s+)?${name}(?:\\s+tak)?\\b`, 'i');
    if (weekdayPattern.test(lower)) {
      results.push({ date: formatDate(nextWeekday(dayIdx, today)), raw: name, type: dateType });
    }
  }

  // "agle hafte" / "next week" / "अगले हफ्ते"
  if (/\b(agle\s+hafte|next\s+week|अगले\s+हफ्ते)\b/.test(lower)) {
    // Next Monday
    results.push({ date: formatDate(nextWeekday(1, today)), raw: 'agle hafte', type: dateType });
  }

  // "15 tareekh" / "15 tarikh" / "15th" / "15 तारीख"
  const tareekPattern = /(\d{1,2})\s*(?:tareekh|tarikh|तारीख|th|st|nd|rd)?\s*(?:ko|को)?/;
  const tareekMatch = lower.match(tareekPattern);
  if (tareekMatch && !dinMatch) {
    // Don't match if we already matched "N din baad"
    const day = parseInt(tareekMatch[1], 10);
    if (day >= 1 && day <= 31) {
      // If the day has passed this month, use next month
      let targetDate = new Date(today.getFullYear(), today.getMonth(), day);
      if (targetDate <= today) {
        targetDate = new Date(today.getFullYear(), today.getMonth() + 1, day);
      }
      // Only add if explicitly looks like a date reference (has tareekh/tarikh/th etc.)
      if (/tareekh|tarikh|तारीख/i.test(tareekMatch[0]) ||
          /\b\d{1,2}(?:th|st|nd|rd)\b/.test(tareekMatch[0])) {
        results.push({ date: formatDate(targetDate), raw: tareekMatch[0], type: dateType });
      }
    }
  }

  // "mahine ke end tak" / "month end" / "महीने के अंत तक"
  if (/\b(mahine\s+ke\s+end|month\s*end|महीने\s+के\s+अंत)\b/.test(lower)) {
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    results.push({ date: formatDate(lastDay), raw: 'mahine ke end', type: dateType });
  }

  return results;
}

/**
 * Extract the first date from text. Convenience wrapper.
 */
export function extractDate(text: string, reference?: Date): ParsedDate | null {
  const dates = parseDates(text, reference);
  return dates.length > 0 ? dates[0] : null;
}

export { getToday, formatDate, addDays, nextWeekday };
