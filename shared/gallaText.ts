// shared/gallaText.ts — every Galla Milan line (spoken and shown). Money is formatted by code; kn/mr unreviewed.
import type { Explanation } from './reconcile.js';

export type GallaLang = 'hi' | 'en' | 'kn' | 'mr';
export type GallaKey =
  | 'started' | 'running' | 'added' | 'chillarAdded' | 'removed' | 'recount' | 'reset' | 'fraction' | 'notANote' | 'needCount' | 'unclear' | 'tooMany'
  | 'matched' | 'short' | 'extra' | 'expectedIs' | 'expectedHidden' | 'unknownModes' | 'closedAsIs' | 'closedMatched' | 'cancelled' | 'nothingCounted'
  | 'confirmExpense' | 'confirmWithdrawal' | 'confirmOpening' | 'savedEntry' | 'notSaved' | 'confirmFix' | 'fixDone' | 'noSuchFix' | 'recordPaymentHint' | 'expenseHint'
  | 'MODE_MISMATCH_short' | 'MODE_MISMATCH_extra' | 'NOT_COLLECTED' | 'DUPLICATE' | 'UNRECORDED_EXPENSE' | 'UNRECORDED_RECEIPT' | 'UNRECORDED_RECEIPT_who' | 'PAIRS_short' | 'PAIRS_extra'
  | 'title' | 'counted' | 'expected' | 'gap' | 'opening' | 'receipts' | 'expenses' | 'withdrawals' | 'notCountedToday' | 'hisaabRow' | 'offline';

const T: Record<GallaLang, Record<GallaKey, string>> = {
  hi: {
    started: 'Galla ginti shuru. Boliye, jaise "500 ke 5". Khatam ho to "ho gaya" boliye.',
    running: 'Kul {total}.', added: '{denom} ke {count}: {sub}. Kul {total}.', chillarAdded: 'Chillar {amount}. Kul {total}.',
    removed: '{denom} wale hata diye. Kul {total}.', recount: '{denom} phir se giniye. Kul {total}.', reset: 'Sab zero. Phir se giniye.',
    fraction: 'Note poore hote hain. {denom} ke kitne note? Poori ginti boliye.', notANote: '{value} ka note nahi hota. 2000, 500, 200, 100, 50, 20 ya 10 boliye.',
    needCount: '{denom} ke kitne note?', unclear: 'Samajh nahi aaya. Aise boliye: "500 ke 5".', tooMany: '{value} note ek baar mein bahut zyada hain. Dobara boliye.',
    matched: 'Galla mil gaya: {counted}.', short: 'Galle mein {gap} kam hain. Gina {counted}, hona tha {expected}.', extra: 'Galle mein {gap} zyada hain. Gina {counted}, hona tha {expected}.',
    expectedIs: 'Hona chahiye: {expected}.', expectedHidden: 'Ginti poori hone par dikhega. "expected dikhao" bolkar abhi dekh sakte hain.',
    unknownModes: '{n} payment ka mode pata nahi, unhe cash maana.', closedAsIs: 'Galla {gap} ke farak ke saath band kiya.', closedMatched: 'Galla band. Sab mil gaya.',
    cancelled: 'Ginti chhod di. Kuch save nahi hua.', nothingCounted: 'Abhi kuch nahi gina.',
    confirmExpense: '{note} {amount} ka kharcha likhoon? Haan boliye.', confirmWithdrawal: 'Aapne galle se {amount} nikale, likhoon? Haan boliye.',
    confirmOpening: 'Subah galle mein {amount} the, likhoon? Haan boliye.', savedEntry: 'Likh liya.', notSaved: 'Theek hai, nahi likha.',
    confirmFix: '{line} Theek karoon? Haan boliye.', fixDone: 'Theek kar diya. Purani entry waisi hi hai; nayi correction judi.', noSuchFix: 'Is number ka sujhaav nahi hai.',
    recordPaymentHint: 'Payment aise likhiye: "{who} ne {amount} diye".', expenseHint: 'Kharcha aise likhiye: "chai 50 kharcha".',
    MODE_MISMATCH_short: '{who} ka {amount} shayad UPI se aaya tha, cash nahi.', MODE_MISMATCH_extra: '{who} ka {amount} UPI likha hai, shayad cash mein aaya.',
    NOT_COLLECTED: '{who} ka {amount} likha hai, shayad abhi liya nahi.', DUPLICATE: '{who} ka {amount} do baar likha gaya lagta hai.',
    UNRECORDED_EXPENSE: 'Shayad {amount} ka koi kharcha likhna reh gaya.', UNRECORDED_RECEIPT: 'Shayad {amount} ka koi payment likhna reh gaya.',
    UNRECORDED_RECEIPT_who: '{who} ka {amount} baaki tha; shayad unhone diya aur likha nahi.',
    PAIRS_short: '{who} ke payment milkar {amount}; shayad dono UPI the.', PAIRS_extra: '{who} ke payment milkar {amount}; shayad dono cash the.',
    title: 'Galla Milan', counted: 'Gina', expected: 'Hona chahiye', gap: 'Farak', opening: 'Subah ka galla', receipts: 'Aaj aaya',
    expenses: 'Kharcha', withdrawals: 'Nikale', notCountedToday: 'Aaj galla nahi gina', hisaabRow: 'Galla: gina {counted}, hona tha {expected}, farak {gap}',
    offline: 'Ginti phone par hi hoti hai; AI ki zaroorat nahi.',
  },
  en: {
    started: 'Cash count started. Say it like "500 ke 5". Say "done" at the end.',
    running: 'Total {total}.', added: '{denom} × {count}: {sub}. Total {total}.', chillarAdded: 'Coins {amount}. Total {total}.',
    removed: '{denom} notes removed. Total {total}.', recount: 'Count the {denom} notes again. Total {total}.', reset: 'All zero. Count again.',
    fraction: 'Notes are whole. How many {denom} notes? Say a whole number.', notANote: 'There is no {value} note. Say 2000, 500, 200, 100, 50, 20 or 10.',
    needCount: 'How many {denom} notes?', unclear: 'I did not get that. Say it like "500 ke 5".', tooMany: '{value} notes at once is too many. Say it again.',
    matched: 'The cash matches: {counted}.', short: 'The galla is {gap} short. Counted {counted}, expected {expected}.', extra: 'The galla has {gap} extra. Counted {counted}, expected {expected}.',
    expectedIs: 'Expected: {expected}.', expectedHidden: 'Shown when the count is done. Say "expected dikhao" to see it now.',
    unknownModes: '{n} payments have no mode, counted as cash.', closedAsIs: 'Galla closed with a {gap} difference.', closedMatched: 'Galla closed. Everything matches.',
    cancelled: 'Count dropped. Nothing saved.', nothingCounted: 'Nothing counted yet.',
    confirmExpense: 'Write an expense of {amount} for {note}? Say haan.', confirmWithdrawal: 'You took {amount} from the galla, write it? Say haan.',
    confirmOpening: 'The galla had {amount} this morning, write it? Say haan.', savedEntry: 'Written.', notSaved: 'OK, not written.',
    confirmFix: '{line} Fix it? Say haan.', fixDone: 'Fixed. The old entry is unchanged; a new correction was added.', noSuchFix: 'There is no suggestion with that number.',
    recordPaymentHint: 'Record the payment like: "{who} ne {amount} diye".', expenseHint: 'Record the expense like: "chai 50 kharcha".',
    MODE_MISMATCH_short: "{who}'s {amount} may have come by UPI, not cash.", MODE_MISMATCH_extra: "{who}'s {amount} is written as UPI; it may have been cash.",
    NOT_COLLECTED: "{who}'s {amount} is written down but may not have been collected yet.", DUPLICATE: "{who}'s {amount} looks written twice.",
    UNRECORDED_EXPENSE: 'An expense of {amount} may not have been written down.', UNRECORDED_RECEIPT: 'A payment of {amount} may not have been written down.',
    UNRECORDED_RECEIPT_who: '{who} owed {amount}; they may have paid and it was not written.',
    PAIRS_short: "{who}'s payments add up to {amount}; both may have been UPI.", PAIRS_extra: "{who}'s payments add up to {amount}; both may have been cash.",
    title: 'Galla Milan', counted: 'Counted', expected: 'Expected', gap: 'Difference', opening: 'Morning float', receipts: 'Received today',
    expenses: 'Expenses', withdrawals: 'Taken out', notCountedToday: 'Galla not counted today', hisaabRow: 'Galla: counted {counted}, expected {expected}, difference {gap}',
    offline: 'The count runs on the phone; no AI needed.',
  },
  kn: {
    started: 'ಗಲ್ಲಾ ಎಣಿಕೆ ಶುರು. "500 ರ 5" ಹಾಗೆ ಹೇಳಿ. ಮುಗಿದಾಗ "ಆಯ್ತು" ಎನ್ನಿ.',
    running: 'ಒಟ್ಟು {total}.', added: '{denom} ರ {count}: {sub}. ಒಟ್ಟು {total}.', chillarAdded: 'ಚಿಲ್ಲರೆ {amount}. ಒಟ್ಟು {total}.',
    removed: '{denom} ನೋಟುಗಳನ್ನು ತೆಗೆದೆ. ಒಟ್ಟು {total}.', recount: '{denom} ಮತ್ತೆ ಎಣಿಸಿ. ಒಟ್ಟು {total}.', reset: 'ಎಲ್ಲಾ ಸೊನ್ನೆ. ಮತ್ತೆ ಎಣಿಸಿ.',
    fraction: 'ನೋಟುಗಳು ಪೂರ್ಣ. {denom} ರ ಎಷ್ಟು ನೋಟು? ಪೂರ್ಣ ಸಂಖ್ಯೆ ಹೇಳಿ.', notANote: '{value} ನೋಟು ಇಲ್ಲ. 2000, 500, 200, 100, 50, 20 ಅಥವಾ 10 ಹೇಳಿ.',
    needCount: '{denom} ರ ಎಷ್ಟು ನೋಟು?', unclear: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. "500 ರ 5" ಹಾಗೆ ಹೇಳಿ.', tooMany: 'ಒಮ್ಮೆಗೆ {value} ನೋಟು ತುಂಬಾ ಹೆಚ್ಚು. ಮತ್ತೆ ಹೇಳಿ.',
    matched: 'ಗಲ್ಲಾ ಹೊಂದಿದೆ: {counted}.', short: 'ಗಲ್ಲಾದಲ್ಲಿ {gap} ಕಡಿಮೆ. ಎಣಿಸಿದ್ದು {counted}, ಇರಬೇಕಾದ್ದು {expected}.', extra: 'ಗಲ್ಲಾದಲ್ಲಿ {gap} ಹೆಚ್ಚು. ಎಣಿಸಿದ್ದು {counted}, ಇರಬೇಕಾದ್ದು {expected}.',
    expectedIs: 'ಇರಬೇಕಾದ್ದು: {expected}.', expectedHidden: 'ಎಣಿಕೆ ಮುಗಿದಾಗ ಕಾಣುತ್ತದೆ. ಈಗ ನೋಡಲು "expected dikhao" ಎನ್ನಿ.',
    unknownModes: '{n} ಪಾವತಿಗಳ ವಿಧ ಗೊತ್ತಿಲ್ಲ, ನಗದು ಎಂದು ಎಣಿಸಿದೆ.', closedAsIs: '{gap} ವ್ಯತ್ಯಾಸದೊಂದಿಗೆ ಗಲ್ಲಾ ಮುಚ್ಚಿದೆ.', closedMatched: 'ಗಲ್ಲಾ ಮುಚ್ಚಿದೆ. ಎಲ್ಲಾ ಹೊಂದಿದೆ.',
    cancelled: 'ಎಣಿಕೆ ಬಿಟ್ಟೆ. ಏನೂ ಉಳಿಸಿಲ್ಲ.', nothingCounted: 'ಇನ್ನೂ ಏನೂ ಎಣಿಸಿಲ್ಲ.',
    confirmExpense: '{note} {amount} ಖರ್ಚು ಬರೆಯಲೇ? ಹೌದು ಎನ್ನಿ.', confirmWithdrawal: 'ಗಲ್ಲಾದಿಂದ {amount} ತೆಗೆದಿರಿ, ಬರೆಯಲೇ? ಹೌದು ಎನ್ನಿ.',
    confirmOpening: 'ಬೆಳಿಗ್ಗೆ ಗಲ್ಲಾದಲ್ಲಿ {amount} ಇತ್ತು, ಬರೆಯಲೇ? ಹೌದು ಎನ್ನಿ.', savedEntry: 'ಬರೆದೆ.', notSaved: 'ಸರಿ, ಬರೆಯಲಿಲ್ಲ.',
    confirmFix: '{line} ಸರಿ ಮಾಡಲೇ? ಹೌದು ಎನ್ನಿ.', fixDone: 'ಸರಿ ಮಾಡಿದೆ. ಹಳೆಯ ದಾಖಲೆ ಹಾಗೇ ಇದೆ; ಹೊಸ ತಿದ್ದುಪಡಿ ಸೇರಿದೆ.', noSuchFix: 'ಆ ಸಂಖ್ಯೆಯ ಸಲಹೆ ಇಲ್ಲ.',
    recordPaymentHint: 'ಪಾವತಿ ಹೀಗೆ ಬರೆಯಿರಿ: "{who} ne {amount} diye".', expenseHint: 'ಖರ್ಚು ಹೀಗೆ ಬರೆಯಿರಿ: "chai 50 kharcha".',
    MODE_MISMATCH_short: '{who} ಅವರ {amount} ಬಹುಶಃ UPI ಮೂಲಕ ಬಂದಿದೆ, ನಗದು ಅಲ್ಲ.', MODE_MISMATCH_extra: '{who} ಅವರ {amount} UPI ಎಂದು ಬರೆದಿದೆ; ಬಹುಶಃ ನಗದು.',
    NOT_COLLECTED: '{who} ಅವರ {amount} ಬರೆದಿದೆ, ಬಹುಶಃ ಇನ್ನೂ ಪಡೆದಿಲ್ಲ.', DUPLICATE: '{who} ಅವರ {amount} ಎರಡು ಬಾರಿ ಬರೆದಂತಿದೆ.',
    UNRECORDED_EXPENSE: '{amount} ಖರ್ಚು ಬರೆಯದೇ ಉಳಿದಿರಬಹುದು.', UNRECORDED_RECEIPT: '{amount} ಪಾವತಿ ಬರೆಯದೇ ಉಳಿದಿರಬಹುದು.',
    UNRECORDED_RECEIPT_who: '{who} ಅವರಿಗೆ {amount} ಬಾಕಿ ಇತ್ತು; ಕೊಟ್ಟಿರಬಹುದು, ಬರೆದಿಲ್ಲ.',
    PAIRS_short: '{who} ಅವರ ಪಾವತಿಗಳು ಸೇರಿ {amount}; ಎರಡೂ UPI ಆಗಿರಬಹುದು.', PAIRS_extra: '{who} ಅವರ ಪಾವತಿಗಳು ಸೇರಿ {amount}; ಎರಡೂ ನಗದು ಆಗಿರಬಹುದು.',
    title: 'ಗಲ್ಲಾ ಮಿಲನ', counted: 'ಎಣಿಸಿದ್ದು', expected: 'ಇರಬೇಕಾದ್ದು', gap: 'ವ್ಯತ್ಯಾಸ', opening: 'ಬೆಳಿಗ್ಗೆಯ ಗಲ್ಲಾ', receipts: 'ಇಂದು ಬಂದದ್ದು',
    expenses: 'ಖರ್ಚು', withdrawals: 'ತೆಗೆದದ್ದು', notCountedToday: 'ಇಂದು ಗಲ್ಲಾ ಎಣಿಸಿಲ್ಲ', hisaabRow: 'ಗಲ್ಲಾ: ಎಣಿಸಿದ್ದು {counted}, ಇರಬೇಕಾದ್ದು {expected}, ವ್ಯತ್ಯಾಸ {gap}',
    offline: 'ಎಣಿಕೆ ಫೋನ್‌ನಲ್ಲೇ; AI ಬೇಕಿಲ್ಲ.',
  },
  mr: {
    started: 'गल्ला मोजणी सुरू. "500 च्या 5" असे सांगा. संपल्यावर "झाले" म्हणा.',
    running: 'एकूण {total}.', added: '{denom} च्या {count}: {sub}. एकूण {total}.', chillarAdded: 'सुट्टे {amount}. एकूण {total}.',
    removed: '{denom} च्या नोटा काढल्या. एकूण {total}.', recount: '{denom} पुन्हा मोजा. एकूण {total}.', reset: 'सगळे शून्य. पुन्हा मोजा.',
    fraction: 'नोटा पूर्ण असतात. {denom} च्या किती नोटा? पूर्ण संख्या सांगा.', notANote: '{value} ची नोट नसते. 2000, 500, 200, 100, 50, 20 किंवा 10 सांगा.',
    needCount: '{denom} च्या किती नोटा?', unclear: 'समजले नाही. "500 च्या 5" असे सांगा.', tooMany: 'एकदम {value} नोटा खूप जास्त. पुन्हा सांगा.',
    matched: 'गल्ला जुळला: {counted}.', short: 'गल्ल्यात {gap} कमी. मोजले {counted}, असायला हवे {expected}.', extra: 'गल्ल्यात {gap} जास्त. मोजले {counted}, असायला हवे {expected}.',
    expectedIs: 'असायला हवे: {expected}.', expectedHidden: 'मोजणी संपल्यावर दिसेल. आत्ता पाहण्यासाठी "expected dikhao" म्हणा.',
    unknownModes: '{n} पेमेंटचा प्रकार माहीत नाही, रोख धरले.', closedAsIs: '{gap} फरकासह गल्ला बंद केला.', closedMatched: 'गल्ला बंद. सगळे जुळले.',
    cancelled: 'मोजणी सोडली. काही सेव्ह नाही.', nothingCounted: 'अजून काही मोजले नाही.',
    confirmExpense: '{note} {amount} खर्च लिहू? हो म्हणा.', confirmWithdrawal: 'गल्ल्यातून {amount} काढले, लिहू? हो म्हणा.',
    confirmOpening: 'सकाळी गल्ल्यात {amount} होते, लिहू? हो म्हणा.', savedEntry: 'लिहिले.', notSaved: 'ठीक आहे, लिहिले नाही.',
    confirmFix: '{line} दुरुस्त करू? हो म्हणा.', fixDone: 'दुरुस्त केले. जुनी नोंद तशीच आहे; नवी दुरुस्ती जोडली.', noSuchFix: 'त्या क्रमांकाची सूचना नाही.',
    recordPaymentHint: 'पेमेंट असे लिहा: "{who} ne {amount} diye".', expenseHint: 'खर्च असा लिहा: "chai 50 kharcha".',
    MODE_MISMATCH_short: '{who} यांचे {amount} कदाचित UPI ने आले, रोख नाही.', MODE_MISMATCH_extra: '{who} यांचे {amount} UPI लिहिले आहे; कदाचित रोख.',
    NOT_COLLECTED: '{who} यांचे {amount} लिहिले आहे, कदाचित अजून घेतले नाही.', DUPLICATE: '{who} यांचे {amount} दोनदा लिहिलेले दिसते.',
    UNRECORDED_EXPENSE: '{amount} चा खर्च लिहायचा राहिला असेल.', UNRECORDED_RECEIPT: '{amount} चे पेमेंट लिहायचे राहिले असेल.',
    UNRECORDED_RECEIPT_who: '{who} यांचे {amount} बाकी होते; कदाचित दिले आणि लिहिले नाही.',
    PAIRS_short: '{who} यांची पेमेंट मिळून {amount}; दोन्ही UPI असतील.', PAIRS_extra: '{who} यांची पेमेंट मिळून {amount}; दोन्ही रोख असतील.',
    title: 'गल्ला मिलान', counted: 'मोजले', expected: 'असायला हवे', gap: 'फरक', opening: 'सकाळचा गल्ला', receipts: 'आज आले',
    expenses: 'खर्च', withdrawals: 'काढले', notCountedToday: 'आज गल्ला मोजला नाही', hisaabRow: 'गल्ला: मोजले {counted}, असायला हवे {expected}, फरक {gap}',
    offline: 'मोजणी फोनवरच; AI लागत नाही.',
  },
};
export const GALLA_TEXT_UNREVIEWED: GallaLang[] = ['kn', 'mr'];

export function gallaLang(lang: string | null | undefined): GallaLang {
  const l = String(lang || 'hi').slice(0, 2).toLowerCase();
  return l === 'en' || l === 'kn' || l === 'mr' ? l : 'hi';
}
/** ₹ amounts in Indian grouping, from code. */
export function rupeesText(n: number): string {
  const neg = n < 0;
  return `${neg ? '-' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
}
export function gallaText(lang: string | null | undefined, key: GallaKey, vars: Record<string, string | number> = {}): string {
  const s = T[gallaLang(lang)][key] ?? T.hi[key];
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}
export const allGallaTemplates = () => T;

/** One explanation as a sentence (template). */
export function explanationLine(lang: string | null | undefined, e: Explanation, gapSign: 'short' | 'extra'): string {
  const who = e.customers.join(lang && lang.startsWith('en') ? ' + ' : ' + ');
  const amount = rupeesText(e.amount);
  switch (e.code) {
    case 'MODE_MISMATCH': return gallaText(lang, gapSign === 'short' ? 'MODE_MISMATCH_short' : 'MODE_MISMATCH_extra', { who, amount });
    case 'PAIRS': return gallaText(lang, gapSign === 'short' ? 'PAIRS_short' : 'PAIRS_extra', { who, amount });
    case 'UNRECORDED_RECEIPT': return e.customers.length ? gallaText(lang, 'UNRECORDED_RECEIPT_who', { who, amount }) : gallaText(lang, 'UNRECORDED_RECEIPT', { amount });
    default: return gallaText(lang, e.code, { who, amount });
  }
}
