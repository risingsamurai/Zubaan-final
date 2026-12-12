// shared/denominations.ts — Galla Milan: spoken cash count -> note counts. Pure code, no AI, works offline.
// "500 ke 5, 100 ke 12" adds (batch counting); "nahi, 500 ke paanch" sets; "500 wale hatao" removes;
// "phir se 100" recounts 100; "chillar 85" adds coins. "500 ke 3.5" and non-notes ("300 ke 2") are refused.
import { spokenNumbers } from './productSpeech.js';

export const NOTES = [2000, 500, 200, 100, 50, 20, 10] as const;
export type Note = (typeof NOTES)[number];
export const isNote = (n: number): n is Note => (NOTES as readonly number[]).includes(n);
export const MAX_NOTES_PER_MENTION = 1000;
export const MAX_CHILLAR = 20000;

export interface CashCounts { notes: Partial<Record<Note, number>>; chillar: number }
export const emptyCounts = (): CashCounts => ({ notes: {}, chillar: 0 });

export type CountOp =
  | { op: 'add' | 'set'; denom: Note; count: number }
  | { op: 'chillar'; mode: 'add' | 'set'; amount: number }
  | { op: 'remove'; denom: Note | 'chillar' }
  | { op: 'recount'; denom: Note | 'chillar' }
  | { op: 'reset' };
export type CountError = 'fraction' | 'not_a_note' | 'need_count' | 'unclear' | 'too_many';
export type CountParse = { ok: true; ops: CountOp[] } | { ok: false; error: CountError; denom?: number; value?: number };

// words the general number parser leaves out
const HUNDRED = /^(sau|so|sou|sao|सौ|hundred|ನೂರು|ನೂರರ|ನೂರ|शंभर|शंभराच्या|शंभरच्या)$/;
const EXTRA_WORDS: Record<string, number> = {
  pansau: 500, 'पाँसौ': 500, 'ಐನೂರು': 500, 'ಐನೂರರ': 500, 'ಐನೂರ': 500, 'पाचशे': 500, 'पाचशेच्या': 500,
  'ಇನ್ನೂರು': 200, 'ಇನ್ನೂರರ': 200, 'दोनशे': 200, 'दोनशेच्या': 200,
  'अकरा': 11, 'बारा': 12, 'तेरा': 13, 'चौदा': 14, 'पंधरा': 15, 'सोळा': 16, 'सतरा': 17, 'अठरा': 18, 'एकोणीस': 19,
  pachaasi: 85, pachasi: 85, pachchasi: 85, 'पचासी': 85,
};
const FRACTION = /^(saadhe|sadhe|saade|dedh|derh|dhai|dhaai|paune|pone|sava|savaa|साढ़े|साढे|डेढ़|ढाई|पौने|सवा|ಮುಕ್ಕಾಲು|ಒಂದೂವರೆ|ಎರಡೂವರೆ|ಅರ್ಧ|half|दीड|अडीच|साडे|पावणे|सव्वा)$/;
const DENOM_CUE = /^(ke|ka|ki|kay|wale|wala|waale|waala|vale|vala|rs|rupaye|rupay|rupees?|rupaiya|रुपये|रुपए|के|का|की|वाले|वाला|ರ|ರೂಪಾಯಿ|ರೂ|ದ|chya|cha|chi|che|च्या|चे|ची|चा|of|x|into|times|guna|×|\*)$/;
const COUNT_CUE = /^(note|notes|noton|nota|notan|नोट|नोटा|नोटें|ನೋಟು|ನೋಟುಗಳು|piece|pieces|ta|tho|ಗಳು)$/;
const CHILLAR = /^(chillar|chhutta|chutta|chhutte|change|coins?|sikke|sikka|chillad|ಚಿಲ್ಲರೆ|ನಾಣ್ಯ|ನಾಣ್ಯಗಳು|सुट्टे|चिल्लर|सिक्के|नाणी|छुट्टा)$/;
const REMOVE = /^(hatao|hata|hatado|remove|delete|cancel|nikaal|हटाओ|हटा|ತೆಗೆ|ತೆಗೆದುಹಾಕು|ತೆಗೆಯಿರಿ|काढा|काढून)$/;
const RECOUNT = /^(dobara|dubara|recount|again|ಮತ್ತೆ|पुन्हा|दोबारा)$/;
const CORRECTION_START = /^(nahi|nahin|nai|na|galat|no|not|sorry|actually|ನಹಿ|ಇಲ್ಲ|ಅಲ್ಲ|नाही|नहीं|गलत|चूक)$/;
const RESET_ALL = /^(phir se shuru|fir se shuru|start again|restart|sab hatao|sab zero|zero karo|sab clear|ಮತ್ತೆ ಶುರು|ಎಲ್ಲಾ ತೆಗೆ|पुन्हा सुरू|सब हटाओ|फिर से शुरू)$/;

function prepCount(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d)\s*[x×*]\s*(\d)/g, '$1 x $2')
    .replace(/\b(\d+)s\b/g, '$1')
    .replace(/₹\s*/g, '')
    .replace(/\b(phir|fir)\s+se\b/g, 'dobara')
    .replace(/फिर से/g, 'दोबारा')
    .replace(/\s+/g, ' ')
    .trim();
}

interface N { value: number; start: number; end: number }
/** numbers with positions, filling the general parser's gaps (standalone hundreds, kn/mr note words, fractions). */
function numbersIn(segment: string): { tokens: string[]; nums: N[]; fraction: boolean } {
  const { tokens, nums } = spokenNumbers(segment);
  const covered = new Set<number>();
  for (const n of nums) for (let k = n.start; k <= n.end; k++) covered.add(k);
  const out: N[] = nums.map((n) => ({ ...n }));
  let fraction = nums.some((n) => !Number.isInteger(n.value));
  tokens.forEach((t, i) => {
    if (FRACTION.test(t)) fraction = true;
    if (covered.has(i)) return;
    if (EXTRA_WORDS[t] !== undefined) { out.push({ value: EXTRA_WORDS[t], start: i, end: i }); return; }
    if (HUNDRED.test(t)) {
      const prev = out.find((n) => n.end === i - 1 && n.value < 10);
      if (prev) { prev.value *= 100; prev.end = i; } else out.push({ value: 100, start: i, end: i });
    }
  });
  out.sort((a, b) => a.start - b.start);
  return { tokens, nums: out, fraction };
}

function parseSegment(seg: string, correction: boolean): CountParse {
  const { tokens, nums, fraction } = numbersIn(seg);
  if (!tokens.length) return { ok: true, ops: [] };
  const has = (re: RegExp) => tokens.some((t) => re.test(t));
  const isChillar = has(CHILLAR);
  if (has(REMOVE)) {
    if (isChillar) return { ok: true, ops: [{ op: 'remove', denom: 'chillar' }] };
    const d = nums.find((n) => isNote(n.value));
    return d ? { ok: true, ops: [{ op: 'remove', denom: d.value as Note }] } : { ok: false, error: nums.length ? 'not_a_note' : 'unclear', value: nums[0]?.value };
  }
  if (has(RECOUNT)) {
    if (isChillar) return { ok: true, ops: [{ op: 'recount', denom: 'chillar' }] };
    const d = nums.find((n) => isNote(n.value));
    if (d && nums.length === 1) return { ok: true, ops: [{ op: 'recount', denom: d.value as Note }] };
  }
  if (isChillar) {
    if (nums.length !== 1) return { ok: false, error: nums.length ? 'unclear' : 'need_count', denom: 0 };
    const amount = nums[0].value;
    if (!Number.isInteger(amount) || fraction) return { ok: false, error: 'fraction', value: amount };
    if (amount > MAX_CHILLAR) return { ok: false, error: 'too_many', value: amount };
    return { ok: true, ops: [{ op: 'chillar', mode: correction ? 'set' : 'add', amount }] };
  }
  if (nums.length === 0) return { ok: true, ops: [] };
  if (nums.length === 1) {
    const v = nums[0].value;
    if (isNote(v) && fraction) return { ok: false, error: 'fraction', denom: v };
    return isNote(v) ? { ok: false, error: 'need_count', denom: v } : { ok: false, error: Number.isInteger(v) ? 'unclear' : 'fraction', value: v };
  }
  if (nums.length > 2) return { ok: false, error: 'unclear' };
  const [a, b] = nums;
  const after = (n: N) => tokens[n.end + 1] || '';
  let denom: N | null = null;
  let count: N | null = null;
  if (isNote(a.value) && DENOM_CUE.test(after(a))) { denom = a; count = b; }
  else if (isNote(b.value) && DENOM_CUE.test(after(b))) { denom = b; count = a; }
  else if (COUNT_CUE.test(after(a)) && isNote(b.value)) { denom = b; count = a; }
  else if (isNote(a.value) && !isNote(b.value)) { denom = a; count = b; }
  else if (isNote(b.value) && !isNote(a.value)) { denom = b; count = a; }
  else if (isNote(a.value) && isNote(b.value)) return { ok: false, error: 'unclear' };
  else return { ok: false, error: 'not_a_note', value: DENOM_CUE.test(after(a)) ? a.value : Math.max(a.value, b.value) };
  if (fraction || !Number.isInteger(count.value)) return { ok: false, error: 'fraction', denom: denom.value, value: count.value };
  if (count.value > MAX_NOTES_PER_MENTION) return { ok: false, error: 'too_many', denom: denom.value, value: count.value };
  return { ok: true, ops: [{ op: correction ? 'set' : 'add', denom: denom.value as Note, count: count.value }] };
}

/** Parse one utterance during counting. Several pieces can be said at once ("500 ke 5, 100 ke 12"). */
export function parseCashCount(text: string): CountParse {
  const t = prepCount(text);
  if (!t) return { ok: true, ops: [] };
  if (RESET_ALL.test(t.replace(/dobara/g, 'phir se'))) return { ok: true, ops: [{ op: 'reset' }] };
  const first = t.split(' ')[0].replace(/[,;:.!]+$/, '');
  const correction = CORRECTION_START.test(first);
  const body = correction ? t.split(' ').slice(1).join(' ') : t;
  const segments = body.split(/\s*(?:,|;|\baur\b|\band\b|\bplus\b|\bphir\b|\bani\b|\bmattu\b|ಮತ್ತು|आणि|और|\.\s)\s*/).map((s) => s.trim()).filter(Boolean);
  const ops: CountOp[] = [];
  for (const s of segments) {
    const r = parseSegment(s, correction);
    if (!r.ok) return r;
    ops.push(...r.ops);
  }
  return { ok: true, ops };
}

export function applyCountOps(counts: CashCounts, ops: CountOp[]): CashCounts {
  const next: CashCounts = { notes: { ...counts.notes }, chillar: counts.chillar };
  for (const o of ops) {
    if (o.op === 'reset') { next.notes = {}; next.chillar = 0; }
    else if (o.op === 'add') next.notes[o.denom] = (next.notes[o.denom] || 0) + o.count;
    else if (o.op === 'set') next.notes[o.denom] = o.count;
    else if (o.op === 'chillar') next.chillar = o.mode === 'set' ? o.amount : next.chillar + o.amount;
    else if (o.op === 'remove' || o.op === 'recount') {
      if (o.denom === 'chillar') next.chillar = 0; else delete next.notes[o.denom];
    }
  }
  return next;
}

export function countsTotal(c: CashCounts): number {
  let s = c.chillar;
  for (const d of NOTES) s += d * (c.notes[d] || 0);
  return s;
}

// ── Galla voice commands (not counting phrases) ──
export type GallaCommand =
  | { kind: 'start' } | { kind: 'done' } | { kind: 'show_expected' } | { kind: 'close_as_is' } | { kind: 'cancel' }
  | { kind: 'expense'; amount: number; note: string } | { kind: 'withdrawal'; amount: number; note: string } | { kind: 'opening'; amount: number }
  | { kind: 'fix'; index: number };

const clean = (s: string) => s.toLowerCase().replace(/[.,!?।]+/g, ' ').replace(/\s+/g, ' ').trim();
const START = /^(galla|galle|gallaa|galla ka|cash|ಗಲ್ಲಾ|गल्ला|गल्ल्याचा)\s*(gino|ginti|ginti karo|ginna hai|count|count karo|milan|milao|milan karo|check karo|ಎಣಿಸು|ಎಣಿಕೆ|ಎಣಿಸಿ|ಮಿಲನ|मोजा|मोजणी|मिलान|गिनो|मिलाओ|गिनती)$|^(count the cash|cash count|count cash|galla milan|गल्ला मिलान|ಗಲ್ಲಾ ಮಿಲನ|गल्ला मिलन)$/;
const DONE = /^(bas|bas ho gaya|ho gaya|ho gya|khatam|ginti khatam|done|that's all|thats all|that is all|finished|ಆಯ್ತು|ಮುಗಿಯಿತು|ಮುಗೀತು|झाले|संपले|झालं|बस|हो गया|खत्म)$/;
const EXPECTED = /^(expected dikhao|expected batao|expected|kitna hona chahiye|kitna hona chahie|show expected|ಎಷ್ಟು ಇರಬೇಕು|ನಿರೀಕ್ಷಿತ ತೋರಿಸು|किती असायला हवे|अपेक्षित दाखवा|कितना होना चाहिए)$/;
const AS_IS = /^(aise hi band karo|aise hi band kar do|aise hi band|waise hi band karo|close as is|close it as is|ಹಾಗೇ ಮುಚ್ಚು|ಹಾಗೆಯೇ ಮುಚ್ಚಿ|असेच बंद करा|ऐसे ही बंद करो)$/;
const CANCEL = /^(galla chhodo|ginti cancel|cancel counting|counting band|ginti band karo|ಎಣಿಕೆ ರದ್ದು|मोजणी रद्द|गिनती बंद करो)$/;
const ORDINAL: Array<[RegExp, number]> = [
  [/^(pehla|pehle|pahla|first|1|ek|ಮೊದಲ|ಮೊದಲನೆಯ|ಮೊದಲನೆಯದು|पहिले|पहिला|पहला)$/, 0],
  [/^(doosra|dusra|second|2|do|ಎರಡನೇ|ಎರಡನೆಯದು|दुसरे|दुसरा|दूसरा)$/, 1],
  [/^(teesra|tisra|third|3|teen|ಮೂರನೇ|तिसरे|तीसरा)$/, 2],
];
const FIX = /^(\S+)\s*(wala|wali|vala|one|ವನ್ನು)?\s*(theek karo|thik karo|sahi karo|fix|fix karo|fix it|ಸರಿ ಮಾಡು|ಸರಿ ಮಾಡಿ|दुरुस्त करा|ठीक करो)$|^fix (the )?(\S+)( one)?$/;
const EXPENSE = /(kharcha|kharch|kharche|expense|spent|kharchi|ಖರ್ಚು|खर्च|ख़र्च)/;
const WITHDRAW = /(nikale|nikala|nikaale|nikaal liye|le liye ghar|ghar le gaya|withdrew|withdrawal|took out|taken out|ತೆಗೆದುಕೊಂಡೆ|ತೆಗೆದೆ|काढले|काढून घेतले|निकाले|निकाला)/;
const OPENING = /(subah|savere|opening|shuru mein|start mein|float|galle mein .* the$|ಬೆಳಿಗ್ಗೆ|ಆರಂಭದಲ್ಲಿ|सकाळी|सुरुवातीला|सुबह)/;
const NOTE_STOP = /^(ka|ke|ki|kharcha|kharch|expense|spent|rupaye|rupay|rs|rupees?|hua|hai|ho|gaya|diya|on|for|the|was|of|ಖರ್ಚು|ರೂಪಾಯಿ|खर्च|रुपये|झाला|हुआ|का|के)$/;

export function detectGallaCommand(text: string): GallaCommand | null {
  const t = clean(text);
  if (!t) return null;
  if (START.test(t)) return { kind: 'start' };
  if (AS_IS.test(t)) return { kind: 'close_as_is' };
  if (EXPECTED.test(t)) return { kind: 'show_expected' };
  if (CANCEL.test(t)) return { kind: 'cancel' };
  if (DONE.test(t)) return { kind: 'done' };
  const fx = t.match(FIX);
  if (fx) {
    const word = fx[1] && !/^fix$/.test(fx[1]) ? fx[1] : fx[5];
    const hit = ORDINAL.find(([re]) => re.test(word || ''));
    if (hit) return { kind: 'fix', index: hit[1] };
  }
  const { tokens, nums } = spokenNumbers(t);
  if (nums.length === 1 && Number.isInteger(nums[0].value) && nums[0].value > 0) {
    const amount = nums[0].value;
    const note = tokens.filter((w, i) => (i < nums[0].start || i > nums[0].end) && !NOTE_STOP.test(w) && !EXPENSE.test(w) && !WITHDRAW.test(w)).join(' ').slice(0, 40);
    if (EXPENSE.test(t)) return { kind: 'expense', amount, note };
    if (WITHDRAW.test(t)) return { kind: 'withdrawal', amount, note: note.replace(/^(maine|mai|main|i|ನಾನು|मी|मैंने)\s*/, '') };
    if (OPENING.test(t) && /(galla|galle|गल्ले|ಗಲ್ಲ|opening|float|the|थे|ಇತ್ತು|होते)/.test(t)) return { kind: 'opening', amount };
  }
  return null;
}
