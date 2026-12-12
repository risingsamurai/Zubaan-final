// shared/workerWages.ts — Worker Wages (Feature 4; was "Karigar Hisaab"). Pure: every wage, total and balance is
// computed by CODE (whole paise). The model only names the worker, task and count; each number is read back.

import { parseNumbers } from './numbers.js';

export const WORKER_LANGS = ['hi', 'en', 'bn', 'ta', 'te', 'kn', 'mr', 'gu', 'pa', 'ml', 'or'] as const;
export type WorkerLang = (typeof WORKER_LANGS)[number];
/** Reviewed UI text exists only for these; the rest show the "unreviewed translation" badge. */
export const REVIEWED_WORKER_LANGS: WorkerLang[] = ['hi', 'en'];

const LANG_WORDS: Array<[RegExp, WorkerLang]> = [
  [/bengali|bangla|बंगाली|বাংলা/i, 'bn'], [/tamil|तमिल|தமிழ்/i, 'ta'], [/telugu|तेलुगु|తెలుగు/i, 'te'], [/kannada|कन्नड़|ಕನ್ನಡ/i, 'kn'],
  [/marathi|मराठी/i, 'mr'], [/gujarati|गुजराती|ગુજરાતી/i, 'gu'], [/punjabi|पंजाबी|ਪੰਜਾਬੀ/i, 'pa'], [/malayalam|मलयालम|മലയാളം/i, 'ml'],
  [/odia|oriya|ओड़िया|ଓଡ଼ିଆ/i, 'or'], [/english|अंग्रेज़ी|angrezi/i, 'en'], [/hindi|हिंदी|हिन्दी/i, 'hi'],
];
/** "speaks Bengali" / "bn" → 'bn'; unknown → 'hi' */
export function workerLang(said: string | null | undefined): WorkerLang {
  const s = String(said || '').trim();
  if ((WORKER_LANGS as readonly string[]).includes(s.toLowerCase())) return s.toLowerCase() as WorkerLang;
  for (const [re, l] of LANG_WORDS) if (re.test(s)) return l;
  return 'hi';
}
export const WORKER_LANG_NAMES: Record<WorkerLang, string> = { hi: 'Hindi', en: 'English', bn: 'Bengali', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', mr: 'Marathi', gu: 'Gujarati', pa: 'Punjabi', ml: 'Malayalam', or: 'Odia' };

const p = (n: number) => Math.round(Number(n) * 100);
const r = (paise: number) => paise / 100;
export const wageMoney = (n: number) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Math.abs(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** quantity × rate, by code (paise) */
export function entryAmount(quantity: number, rate: number): number { return r(Math.round(Number(quantity) * p(rate))); }

export function normTask(s: string | null | undefined): string {
  return String(s || '').toLowerCase().replace(/[^a-zऀ-ॿ ]+/g, ' ')
    .replace(/\b(stitching|silai|work|kaam|piece|pieces|pcs)\b/g, ' ')
    .replace(/\s+/g, ' ').trim().split(' ').map((w) => (w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w)).join(' ');
}
export interface Rate { task: string; rate: number; worker_id: number | null; id: number }
/** The rate for a task: the worker's own (latest) first, then the shop's latest; null = unknown (ask the owner). */
export function rateFor(rates: Rate[], task: string, workerId: number | null): Rate | null {
  const t = normTask(task);
  const same = rates.filter((x) => normTask(x.task) === t || (t.length >= 4 && (normTask(x.task).includes(t) || t.includes(normTask(x.task)))));
  const pick = (list: Rate[]) => list.sort((a, b) => b.id - a.id)[0] || null;
  return pick(same.filter((x) => workerId != null && x.worker_id === workerId)) || pick(same.filter((x) => x.worker_id == null));
}

export interface WorkLine { task: string; quantity: number; rate: number; amount: number }
/** "6 blouses and 2 alterations" with known rates → lines + total, or the tasks that have no rate yet. */
export function priceWork(items: Array<{ task: string; quantity: number }>, rates: Rate[], workerId: number | null): { lines: WorkLine[]; total: number; missing: string[] } {
  const lines: WorkLine[] = [];
  const missing: string[] = [];
  for (const it of items) {
    const q = Number(it.quantity);
    if (!it.task || !Number.isFinite(q) || q === 0) continue;
    const rt = rateFor(rates, it.task, workerId);
    if (!rt) { missing.push(it.task); continue; }
    lines.push({ task: rt.task, quantity: q, rate: rt.rate, amount: entryAmount(q, rt.rate) });
  }
  return { lines, total: r(lines.reduce((s, l) => s + p(l.amount), 0)), missing };
}
/** "6 × ₹150 + 2 × ₹50 = ₹1,000" */
export function workFormula(lines: WorkLine[]): string {
  const total = r(lines.reduce((s, l) => s + p(l.amount), 0));
  return `${lines.map((l) => `${l.quantity} × ${wageMoney(l.rate)}`).join(' + ')} = ${wageMoney(total)}`;
}

export interface Ledger { work: Array<{ amount: number; quantity: number }>; advances: Array<{ amount: number }>; payments: Array<{ amount: number }> }
/** work − advances − payments, by code */
export function wageBalance(l: Ledger): { work: number; pieces: number; advances: number; paid: number; owed: number } {
  const work = l.work.reduce((s, x) => s + p(x.amount), 0);
  const adv = l.advances.reduce((s, x) => s + p(x.amount), 0);
  const paid = l.payments.reduce((s, x) => s + p(x.amount), 0);
  return { work: r(work), pieces: l.work.reduce((s, x) => s + Number(x.quantity || 0), 0), advances: r(adv), paid: r(paid), owed: r(work - adv - paid) };
}

/** The Monday–Sunday week (Asia/Kolkata) that holds the day. */
export function weekOf(dayIso: string): { from: string; to: string } {
  const d = new Date(`${dayIso.slice(0, 10)}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const from = new Date(d.getTime() - dow * 86400000);
  const to = new Date(from.getTime() + 6 * 86400000);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}
export const todayIst = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);
/** "today" / "yesterday" / "kal" (past) / an ISO date → ISO, by code from today (IST) */
export function workDay(said: string | null | undefined, now = Date.now()): string {
  const s = String(said || '').trim().toLowerCase();
  const t = todayIst(now);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/yesterday|kal|कल/.test(s)) return new Date(Date.parse(`${t}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  return t;
}

/** Owner-language lines (en / Roman Hindi). */
const T: Record<'en' | 'hi', Record<string, string>> = {
  en: {
    noWorker: 'I don\'t know a worker called {name}. Say "add worker {name}" first.',
    askRate: 'What is the rate for {task}? Say for example "{task} is 50 per piece".',
    owed: '{name} this week: work {work}, advance {adv}, paid {paid}. You owe {owed}.',
    owedNeg: '{name} this week: work {work}, advance {adv}, paid {paid}. {name} has {owed} more than the work.',
    nothingOwed: 'Nothing is owed to {name} for this week.',
    usual: '{name} usually does {task}.',
    link: 'Namaste {name}. Your work for {from} to {to} is here; please tap Correct or Not correct: {url}',
    noLink: 'The worker link needs a public address (set it in Settings).',
  },
  hi: {
    noWorker: '{name} naam ka karigar nahi mila. Pehle "worker {name} jodo" boliye.',
    askRate: '{task} ka rate kya hai? Jaise boliye "{task} 50 rupaye piece".',
    owed: '{name} is hafte: kaam {work}, advance {adv}, diya {paid}. Aapko {owed} dene hain.',
    owedNeg: '{name} is hafte: kaam {work}, advance {adv}, diya {paid}. {name} ke paas kaam se {owed} zyada hai.',
    nothingOwed: '{name} ka is hafte kuch baaki nahi.',
    usual: '{name} aam taur par {task} karte hain.',
    link: 'Namaste {name}. {from} se {to} tak ka aapka kaam yahan hai; Sahi ya Sahi nahi dabaiye: {url}',
    noLink: 'Worker link ke liye public address chahiye (Settings mein daaliye).',
  },
};
export function wageText(lang: string | null | undefined, key: string, vars: Record<string, string | number> = {}): string {
  const t = T[String(lang || '').startsWith('en') ? 'en' : 'hi'];
  return (t[key] || T.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/** Read-backs (code-made, both app languages) for every worker.* proposal. */
export function workerReadback(kind: string, v: Record<string, any>): { readback_en: string; readback_hi: string } {
  const m = wageMoney;
  switch (kind) {
    case 'worker.add': return {
      readback_en: `Add worker ${v.name}${v.phone ? `, phone ${v.phone}` : ''}, speaks ${WORKER_LANG_NAMES[v.language as WorkerLang] || v.language}. Save it?`,
      readback_hi: `Naya karigar ${v.name}${v.phone ? `, phone ${v.phone}` : ''}, bhasha ${WORKER_LANG_NAMES[v.language as WorkerLang] || v.language}. Save karoon?`,
    };
    case 'worker.rate': return {
      readback_en: `${v.task}: ${m(v.rate)} per piece${v.worker_name ? ` for ${v.worker_name}` : ''}. Save it?`,
      readback_hi: `${v.task}: ${m(v.rate)} har piece${v.worker_name ? `, ${v.worker_name} ke liye` : ''}. Save karoon?`,
    };
    case 'worker.work': return {
      readback_en: `${v.worker_name}, ${v.date}: ${(v.lines as WorkLine[]).map((l) => `${l.quantity} ${l.task}`).join(', ')}. ${workFormula(v.lines)}. Save it?`,
      readback_hi: `${v.worker_name}, ${v.date}: ${(v.lines as WorkLine[]).map((l) => `${l.quantity} ${l.task}`).join(', ')}. ${workFormula(v.lines)}. Save karoon?`,
    };
    case 'worker.correct': return {
      readback_en: `Correction for ${v.worker_name}, ${v.date}, ${v.task}: from ${v.before} to ${v.after} pieces (${v.delta > 0 ? '+' : ''}${v.delta} × ${m(v.rate)} = ${m(v.amount)}), as a new entry. Save it?`,
      readback_hi: `${v.worker_name}, ${v.date}, ${v.task}: ${v.before} se ${v.after} piece (${v.delta > 0 ? '+' : ''}${v.delta} × ${m(v.rate)} = ${m(v.amount)}), nayi entry ke roop mein. Save karoon?`,
    };
    case 'worker.advance': return {
      readback_en: `Advance of ${m(v.amount)} to ${v.worker_name} on ${v.date}. Save it?`,
      readback_hi: `${v.worker_name} ko ${v.date} ko ${m(v.amount)} advance. Save karoon?`,
    };
    case 'worker.settle': return {
      readback_en: `Pay ${v.worker_name} ${m(v.amount)} for ${v.from} to ${v.to} (work ${m(v.work)}, advance ${m(v.advances)}, paid ${m(v.paid)}). Record the payment?`,
      readback_hi: `${v.worker_name} ko ${v.from} se ${v.to} ke ${m(v.amount)} dene hain (kaam ${m(v.work)}, advance ${m(v.advances)}, diya ${m(v.paid)}). Payment likhoon?`,
    };
    default: return { readback_en: 'Save this change?', readback_hi: 'Yeh badlav save karoon?' };
  }
}

/** Worker link page text in the worker's language. hi/en reviewed; others machine-written (badge shown). */
const W: Record<string, Record<WorkerLang, string>> = {
  title: { en: 'Your work', hi: 'आपका काम', bn: 'আপনার কাজ', ta: 'உங்கள் வேலை', te: 'మీ పని', kn: 'ನಿಮ್ಮ ಕೆಲಸ', mr: 'तुमचे काम', gu: 'તમારું કામ', pa: 'ਤੁਹਾਡਾ ਕੰਮ', ml: 'നിങ്ങളുടെ ജോലി', or: 'ଆପଣଙ୍କ କାମ' },
  work: { en: 'Work', hi: 'काम', bn: 'কাজ', ta: 'வேலை', te: 'పని', kn: 'ಕೆಲಸ', mr: 'काम', gu: 'કામ', pa: 'ਕੰਮ', ml: 'ജോലി', or: 'କାମ' },
  advance: { en: 'Advance', hi: 'एडवांस', bn: 'অগ্রিম', ta: 'முன்பணம்', te: 'అడ్వాన్స్', kn: 'ಮುಂಗಡ', mr: 'उचल', gu: 'એડવાન્સ', pa: 'ਪੇਸ਼ਗੀ', ml: 'അഡ്വാൻസ്', or: 'ଅଗ୍ରିମ' },
  paid: { en: 'Paid', hi: 'दिया', bn: 'দেওয়া হয়েছে', ta: 'கொடுத்தது', te: 'ఇచ్చింది', kn: 'ಕೊಟ್ಟದ್ದು', mr: 'दिले', gu: 'આપ્યા', pa: 'ਦਿੱਤੇ', ml: 'നൽകിയത്', or: 'ଦିଆଯାଇଛି' },
  due: { en: 'Amount due', hi: 'बाकी रकम', bn: 'বাকি টাকা', ta: 'நிலுவை தொகை', te: 'బాకీ మొత్తం', kn: 'ಬಾಕಿ ಮೊತ್ತ', mr: 'बाकी रक्कम', gu: 'બાકી રકમ', pa: 'ਬਾਕੀ ਰਕਮ', ml: 'ബാക്കി തുക', or: 'ବାକି ଟଙ୍କା' },
  correct: { en: 'Correct', hi: 'सही है', bn: 'ঠিক আছে', ta: 'சரி', te: 'సరైనది', kn: 'ಸರಿ', mr: 'बरोबर', gu: 'સાચું', pa: 'ਸਹੀ', ml: 'ശരി', or: 'ଠିକ୍' },
  wrong: { en: 'Not correct', hi: 'सही नहीं', bn: 'ঠিক নয়', ta: 'சரியில்லை', te: 'సరికాదు', kn: 'ಸರಿಯಿಲ್ಲ', mr: 'बरोबर नाही', gu: 'સાચું નથી', pa: 'ਸਹੀ ਨਹੀਂ', ml: 'ശരിയല്ല', or: 'ଠିକ୍ ନୁହେଁ' },
  note: { en: 'What is wrong? (optional)', hi: 'क्या गलत है? (ज़रूरी नहीं)', bn: 'কী ভুল? (ঐচ্ছিক)', ta: 'என்ன தவறு? (விருப்பம்)', te: 'ఏమి తప్పు? (ఐచ్ఛికం)', kn: 'ಏನು ತಪ್ಪು? (ಐಚ್ಛಿಕ)', mr: 'काय चूक आहे? (ऐच्छिक)', gu: 'શું ખોટું છે? (વૈકલ્પિક)', pa: 'ਕੀ ਗਲਤ ਹੈ? (ਵਿਕਲਪਿਕ)', ml: 'എന്താണ് തെറ്റ്? (ഐച്ഛികം)', or: 'କ’ଣ ଭୁଲ? (ଇଚ୍ଛାଧୀନ)' },
  thanks: { en: 'Thank you. The owner can see your answer.', hi: 'धन्यवाद। मालिक आपका जवाब देख सकते हैं।', bn: 'ধন্যবাদ। মালিক আপনার উত্তর দেখতে পাবেন।', ta: 'நன்றி. உரிமையாளர் உங்கள் பதிலைப் பார்க்கலாம்.', te: 'ధన్యవాదాలు. యజమాని మీ సమాధానం చూడగలరు.', kn: 'ಧನ್ಯವಾದ. ಮಾಲೀಕರು ನಿಮ್ಮ ಉತ್ತರ ನೋಡಬಹುದು.', mr: 'धन्यवाद. मालक तुमचे उत्तर पाहू शकतात.', gu: 'આભાર. માલિક તમારો જવાબ જોઈ શકે છે.', pa: 'ਧੰਨਵਾਦ। ਮਾਲਕ ਤੁਹਾਡਾ ਜਵਾਬ ਦੇਖ ਸਕਦੇ ਹਨ।', ml: 'നന്ദി. ഉടമയ്ക്ക് നിങ്ങളുടെ മറുപടി കാണാം.', or: 'ଧନ୍ୟବାଦ। ମାଲିକ ଆପଣଙ୍କ ଉତ୍ତର ଦେଖିପାରିବେ।' },
  badge: { en: '', hi: '', bn: 'অনুবাদ যাচাই করা হয়নি (unreviewed translation)', ta: 'மொழிபெயர்ப்பு சரிபார்க்கப்படவில்லை (unreviewed translation)', te: 'అనువాదం సమీక్షించబడలేదు (unreviewed translation)', kn: 'ಅನುವಾದ ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ (unreviewed translation)', mr: 'भाषांतर तपासलेले नाही (unreviewed translation)', gu: 'અનુવાદ ચકાસાયો નથી (unreviewed translation)', pa: 'ਅਨੁਵਾਦ ਜਾਂਚਿਆ ਨਹੀਂ ਗਿਆ (unreviewed translation)', ml: 'വിവർത്തനം പരിശോധിച്ചിട്ടില്ല (unreviewed translation)', or: 'ଅନୁବାଦ ଯାଞ୍ଚ ହୋଇନାହିଁ (unreviewed translation)' },
};
export function workerPageText(lang: string, key: keyof typeof W | string): string {
  const l = workerLang(lang);
  return W[key]?.[l] ?? W[key]?.en ?? key;
}

/** "6 blouses and 2 alterations" / "6 blouse aur 2 alteration" → [{task, quantity}], counts read by CODE. */
export function parseWorkItems(said: string | null | undefined): Array<{ task: string; quantity: number }> {
  const out: Array<{ task: string; quantity: number }> = [];
  for (const seg of String(said || '').split(/\s*(?:,|;|\band\b|\baur\b|&|\+|और)\s*/i)) {
    const words = seg.trim().split(/\s+/).filter(Boolean);
    const nums = parseNumbers(seg.trim());
    if (!nums.length) continue;
    const n = nums[0];
    const task = words.filter((_, i) => i < n.startWord || i > n.endWord)
      .filter((w) => !/^(did|made|ne|kiye|kiya|banaye|banaya|today|aaj|yesterday|kal|pieces?|pcs|piece|nag)$/i.test(w))
      .join(' ').replace(/[.?!]+$/, '').trim();
    if (task && n.value > 0) out.push({ task, quantity: n.value });
  }
  return out;
}
