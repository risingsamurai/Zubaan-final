// shared/shopAsk.ts — "Ask your shop": read-only questions answered from the database.
// Code (not the AI) recognises the question, pulls out the customer name and the date range,
// and computes IST (Asia/Kolkata) ranges. Answers are spoken from i18n templates.

export type ShopTool = 'customer_balance' | 'orders_due' | 'earnings' | 'order_status' | 'at_risk_orders' | 'open_disputes';
export type ShopRange = 'today' | 'tomorrow' | 'this_week' | 'this_month' | 'all';
export interface ShopQuestion { tool: ShopTool; name?: string; range?: ShopRange }

/** Which screen each answer opens on "kholo" / tap. */
export const SHOP_TOOL_SCREEN: Record<ShopTool, string> = {
  customer_balance: 'promise-ledger',
  orders_due: 'promise-ledger',
  earnings: 'daily-hisaab',
  order_status: 'commitment-detail',
  at_risk_orders: 'futuresight',
  open_disputes: 'dispute-twin',
};

function norm(s: string): string {
  return s.toLowerCase().replace(/[?.,!।]/g, ' ').replace(/\s+/g, ' ').trim();
}

function rangeOf(t: string, dflt: ShopRange): ShopRange {
  if (/(tomorrow|kal|कल|ನಾಳೆ|उद्या)/.test(t)) return 'tomorrow';
  if (/(this week|is hafte|iss hafte|is week|इस हफ्ते|इस सप्ताह|ಈ ವಾರ|या आठवड्यात|ह्या आठवड्यात)/.test(t)) return 'this_week';
  if (/(this month|is mahine|iss mahine|इस महीने|ಈ ತಿಂಗಳು|ಈ ತಿಂಗಳ|या महिन्यात)/.test(t)) return 'this_month';
  if (/(today|aaj|आज|ಇಂದು|ಇವತ್ತು)/.test(t)) return 'today';
  return dflt;
}

const NAME = '([^?]{2,40}?)';
// Time words and pronouns are never customer names: "aaj ka hisaab" keeps opening Daily Hisaab.
const NOT_A_NAME = /^(aaj|kal|parso|is hafte|iss hafte|is mahine|iss mahine|today|tomorrow|this week|this month|sab|sabka|sabhi|mera|meri|mere|my|total|dukaan|dukan|shop|आज|कल|सब|मेरा|ಇಂದು|ನಾಳೆ|आज|उद्या)$/;
// Each entry: [tool, patterns]. The first capture group of a name pattern is the customer.
const NAMED: Array<[ShopTool, RegExp[]]> = [
  ['order_status', [
    new RegExp(`^${NAME} (?:ka|ki|ke) order (?:kahan tak|kaha tak|ka status|kab tak|kab milega|ready hai kya|taiyaar hai kya|kaisa hai)`),
    new RegExp(`^(?:what'?s the |what is the )?status of ${NAME}(?:'s)? order$`),
    new RegExp(`^where is ${NAME}(?:'s)? order$`),
    new RegExp(`^is ${NAME}(?:'s)? order ready$`),
    new RegExp(`^${NAME} (?:का|की|के) ऑर्डर (?:कहाँ तक|कहां तक|कब तक|तैयार)`),
    new RegExp(`^${NAME} (?:ಅವರ )?ಆರ್ಡರ್ (?:ಎಲ್ಲಿಗೆ ಬಂತು|ಸ್ಥಿತಿ|ಸಿದ್ಧವಾ|ರೆಡಿ)`),
    new RegExp(`^${NAME} (?:चा|ची|चे|यांची|यांचा|यांचे) ऑर्डर (?:कुठपर्यंत|स्थिती|तयार)`),
  ]],
  ['customer_balance', [
    new RegExp(`^${NAME} (?:ka|ki|ke) (?:kitna|kitne) (?:paisa |paise |rupaye )?(?:baaki|baki|bakaya|dena) (?:hai|he|hain)?$`),
    new RegExp(`^${NAME} (?:ka|ke) (?:balance|hisaab|hisab|baaki)(?: kitna hai| batao| bolo)?$`),
    new RegExp(`^how much (?:does|do) ${NAME} owe(?: me| us)?$`),
    new RegExp(`^(?:what is |what's )${NAME}(?:'s)? balance$`),
    new RegExp(`^${NAME}(?:'s)? balance$`),
    new RegExp(`^${NAME} (?:का|की|के) (?:कितना|कितने) (?:पैसा |पैसे )?बाकी(?: है| हैं)?$`),
    new RegExp(`^${NAME} (?:ಅವರ |ಅವರದು )?(?:ಎಷ್ಟು ಬಾಕಿ|ಬಾಕಿ ಎಷ್ಟು)(?: ಇದೆ)?$`),
    new RegExp(`^${NAME} (?:चे|ची|यांचे|यांची) किती (?:पैसे )?बाकी(?: आहे| आहेत)?$`),
  ]],
];

const UNNAMED: Array<[ShopTool, RegExp[], ShopRange]> = [
  ['earnings', [
    /(aaj|is hafte|iss hafte|is mahine|iss mahine) (?:kitna|kitne) (?:kamaya|kamai|aaya|mila|jama hua|collect hua)/,
    /(aaj|is hafte|is mahine) ki (?:kamai|kamaai|collection)/,
    /how much (?:did i|have i|did we|have we) (?:earn|earned|make|made|collect|collected)/,
    /(?:today'?s|this week'?s|this month'?s) (?:earnings|collection|income)/,
    /(आज|इस हफ्ते|इस महीने) (?:कितना|की) (?:कमाया|कमाई)/,
    /(ಇಂದು|ಇವತ್ತು|ಈ ವಾರ|ಈ ತಿಂಗಳು).*(ಗಳಿಕೆ|ಗಳಿಸಿದೆ|ಎಷ್ಟು ಬಂತು)/,
    /(आज|या आठवड्यात|या महिन्यात).*(कमाई|कमावले|किती जमा)/,
  ], 'today'],
  ['orders_due', [
    /(aaj|kal|is hafte) (?:kya|kaunse|kitne|kaun se) (?:order )?(?:deliver|dena|dene|delivery|dene hain)/,
    /(aaj|kal|is hafte) ki (?:delivery|deliveries)/,
    /(?:what'?s|what is|which orders are) due (today|tomorrow|this week)/,
    /(?:deliveries|orders due) (today|tomorrow|this week)/,
    /(आज|कल|इस हफ्ते) (?:क्या|कौनसे|कितने) .*(?:देना|डिलीवरी)/,
    /(ಇಂದು|ಇವತ್ತು|ನಾಳೆ|ಈ ವಾರ).*(ಡೆಲಿವರಿ|ಕೊಡಬೇಕು)/,
    /(आज|उद्या|या आठवड्यात).*(डिलिव्हरी|द्यायचे|द्यायची)/,
  ], 'today'],
  ['at_risk_orders', [
    /(?:kaunse|kaun se|kitne|kya koi) order (?:risk|khatre) (?:mein|me)/,
    /risk (?:mein|me) kaunse order/,
    /(?:which|any) orders? (?:are |is )?at risk/,
    /^at risk orders$/,
    /(?:कौनसे|कितने) ऑर्डर (?:रिस्क|खतरे) में/,
    /ಅಪಾಯದಲ್ಲಿ.*ಆರ್ಡರ್|ಯಾವ ಆರ್ಡರ್.*ಅಪಾಯ/,
    /धोक्यात.*ऑर्डर|कोणत्या ऑर्डर.*धोक्यात/,
  ], 'all'],
  ['open_disputes', [
    /(?:kitne|kaunse|koi) (?:jhagde|jhagda|jhagre|dispute|disputes) (?:khule|baaki|open)/,
    /(?:how many |any |which )?open disputes?/,
    /(?:कितने|कौनसे) (?:झगड़े|झगडे|विवाद) (?:खुले|बाकी)/,
    /(?:ಎಷ್ಟು|ಯಾವ) ವಿವಾದ/,
    /(?:किती|कोणते) वाद (?:चालू|बाकी)/,
  ], 'all'],
];

/** A read-only shop question, or null. Never matches writes (no numbers are taken as amounts). */
export function detectShopQuestion(text: string): ShopQuestion | null {
  const t = norm(text);
  if (!t) return null;
  for (const [tool, pats, dflt] of UNNAMED) {
    if (pats.some((p) => p.test(t))) {
      const range = tool === 'earnings' || tool === 'orders_due' ? rangeOf(t, dflt) : 'all';
      // 'kal' about money means yesterday, which is not answered: let the normal router handle it
      if (tool === 'earnings' && range === 'tomorrow') return null;
      return { tool, range };
    }
  }
  for (const [tool, pats] of NAMED) {
    for (const p of pats) {
      const m = t.match(p);
      if (m && m[1] && !/\d/.test(m[1]) && !NOT_A_NAME.test(m[1].trim())) return { tool, name: m[1].trim() };
    }
  }
  return null;
}

// ── IST ranges ───────────────────────────────────────────────
const IST_OFFSET_MIN = 330;

/** The IST calendar date (YYYY-MM-DD) of an instant. */
export function istDate(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MIN * 60000).toISOString().slice(0, 10);
}

function istMidnightUtc(ymd: string): Date {
  return new Date(new Date(`${ymd}T00:00:00Z`).getTime() - IST_OFFSET_MIN * 60000);
}

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * [fromUtc, toUtc) instants and [fromDate, toDateExclusive) IST dates for a range.
 * Weeks start on Monday. 'all' spans everything.
 */
export function istRange(range: ShopRange, now: Date = new Date()) {
  const today = istDate(now);
  let from = today;
  let to = addDays(today, 1);
  if (range === 'tomorrow') { from = addDays(today, 1); to = addDays(today, 2); }
  else if (range === 'this_week') {
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
    from = addDays(today, -((dow + 6) % 7));
    to = addDays(from, 7);
  } else if (range === 'this_month') {
    from = `${today.slice(0, 7)}-01`;
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    to = d.toISOString().slice(0, 10);
  } else if (range === 'all') {
    from = '0000-01-01';
    to = '9999-12-31';
  }
  return {
    fromDate: from,
    toDate: to,
    fromUtc: range === 'all' ? '0000-01-01T00:00:00.000Z' : istMidnightUtc(from).toISOString(),
    toUtc: range === 'all' ? '9999-12-31T00:00:00.000Z' : istMidnightUtc(to).toISOString(),
  };
}

/** Name without honorifics, for matching ("Sharma ji" -> "sharma"). */
export function nameCore(name: string): string {
  return norm(name).replace(/\b(ji|jee|sir|madam|bhai|saab|sahab)\b/g, '').replace(/(जी|ಅವರು|ಅವರ|यांचे|यांची)/g, '').replace(/\s+/g, ' ').trim();
}
