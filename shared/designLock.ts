// shared/designLock.ts — Design Lock: the design the customer says becomes a clean front-and-back sketch, drawn by code
// from a fixed set of choices (no model, no image generation). The customer approves the exact sketch on their phone;
// the server stores a fingerprint (SHA-256 of the canonical spec) so the approved design can be matched later.
export type DesignGarment = 'blouse' | 'kurta';
export type NeckFront = 'round' | 'boat' | 'v' | 'sweetheart' | 'square' | 'high';
export type NeckBack = 'round' | 'deep_u' | 'deep_v' | 'boat' | 'square' | 'keyhole';
export type SleeveLen = 'sleeveless' | 'cap' | 'short' | 'elbow' | 'three_quarter' | 'full';
export type SleeveStyle = 'plain' | 'puff' | 'bell';
export type DesignLength = 'crop' | 'regular' | 'long' | 'hip' | 'knee' | 'calf' | 'ankle';
export type Opening = 'front_hooks' | 'back_hooks' | 'back_zip' | 'side_zip';
export interface DesignSpec {
  garment: DesignGarment; neckFront: NeckFront; neckBack: NeckBack; sleeve: SleeveLen; sleeveStyle: SleeveStyle;
  length: DesignLength; opening: Opening; dori: boolean; piping: boolean; lining: boolean; princess: boolean; slit: boolean;
}
export type DesignKey = keyof DesignSpec;
export type DesignLang = 'en' | 'hi' | 'kn' | 'mr';

export function defaultDesign(g: DesignGarment = 'blouse'): DesignSpec {
  return g === 'blouse'
    ? { garment: 'blouse', neckFront: 'round', neckBack: 'round', sleeve: 'short', sleeveStyle: 'plain', length: 'regular', opening: 'front_hooks', dori: false, piping: false, lining: true, princess: false, slit: false }
    : { garment: 'kurta', neckFront: 'round', neckBack: 'round', sleeve: 'three_quarter', sleeveStyle: 'plain', length: 'knee', opening: 'side_zip', dori: false, piping: false, lining: false, princess: false, slit: true };
}
const ENUMS: Record<string, readonly string[]> = {
  garment: ['blouse', 'kurta'], neckFront: ['round', 'boat', 'v', 'sweetheart', 'square', 'high'], neckBack: ['round', 'deep_u', 'deep_v', 'boat', 'square', 'keyhole'],
  sleeve: ['sleeveless', 'cap', 'short', 'elbow', 'three_quarter', 'full'], sleeveStyle: ['plain', 'puff', 'bell'],
  length: ['crop', 'regular', 'long', 'hip', 'knee', 'calf', 'ankle'], opening: ['front_hooks', 'back_hooks', 'back_zip', 'side_zip'],
};
const BLOUSE_LEN = ['crop', 'regular', 'long']; const KURTA_LEN = ['hip', 'knee', 'calf', 'ankle'];
/** Anything outside the fixed choices is dropped back to the default: a spec is always drawable. */
export function cleanDesign(x: any): DesignSpec {
  const g: DesignGarment = x?.garment === 'kurta' ? 'kurta' : 'blouse';
  const d = defaultDesign(g); const out: any = { ...d };
  for (const k of Object.keys(d) as DesignKey[]) {
    const v = x?.[k];
    if (typeof d[k] === 'boolean') { if (typeof v === 'boolean') out[k] = v; }
    else if (typeof v === 'string' && ENUMS[k]?.includes(v)) out[k] = v;
  }
  if (!(g === 'blouse' ? BLOUSE_LEN : KURTA_LEN).includes(out.length)) out.length = d.length;
  if (out.sleeve === 'sleeveless') out.sleeveStyle = 'plain';
  return out as DesignSpec;
}
/** Stable text of a spec (keys sorted): the thing that is fingerprinted. */
export function designCanonical(spec: DesignSpec): string {
  const c = cleanDesign(spec) as any;
  return JSON.stringify(Object.keys(c).sort().reduce((o: any, k) => { o[k] = c[k]; return o; }, {}));
}

// ── words → spec. A clause that names the back ("peeche", "back", "पीछे") sets the back neck. ─────────────────────
const W = (s: string) => new RegExp(s, 'i');
const FRONT_NECK: Array<[RegExp, NeckFront]> = [
  [W('sweet\\s*heart|dil\\s*(?:wala|shape)?|दिल'), 'sweetheart'], [W('\\bboat\\b|\\bbot\\b|naav|नाव|बोट'), 'boat'],
  [W('\\bv\\b[\\s-]*(?:neck|gala|cut)?|v-neck|वी'), 'v'], [W('square|chaukor|chokor|चौकोर|स्क्वायर'), 'square'],
  [W('high\\s*neck|band\\s*gala|collar|chinese|कॉलर|बंद\\s*गला|हाई\\s*नेक'), 'high'], [W('round|\\bgol\\b|गोल|राउंड'), 'round'],
];
const BACK_NECK: Array<[RegExp, NeckBack]> = [
  [W('key\\s*hole|keyhole|चाबी'), 'keyhole'], [W('deep\\s*v|gehra\\s*v|\\bv\\b'), 'deep_v'], [W('deep|gehra|गहरा|\\bu\\b|यू'), 'deep_u'],
  [W('\\bboat\\b|\\bbot\\b|बोट'), 'boat'], [W('square|chaukor|चौकोर'), 'square'], [W('round|\\bgol\\b|गोल'), 'round'],
];
const SLEEVES: Array<[RegExp, SleeveLen]> = [
  [W('sleeve\\s*less|sleeveless|bina\\s*(?:baju|bazu|aasteen|aastin|sleeve)|बिना\\s*(?:बाजू|आस्तीन)|स्लीवलेस'), 'sleeveless'],
  [W('three\\s*quarter|3\\s*/\\s*4|teen\\s*chauthai|तीन\\s*चौथाई'), 'three_quarter'],
  [W('full\\s*(?:sleeve|baju|bazu)|poori\\s*(?:baju|bazu|aasteen)|puri\\s*(?:baju|bazu|aasteen)|lambi\\s*(?:baju|bazu|aasteen)|पूरी\\s*बाजू|लंबी\\s*बाजू|फुल\\s*स्लीव'), 'full'],
  [W('elbow|kohni|कोहनी'), 'elbow'], [W('cap\\s*sleeve|\\bcap\\b|कैप'), 'cap'],
  [W('short\\s*sleeve|half\\s*sleeve|chhoti\\s*(?:baju|bazu|aasteen)|छोटी\\s*बाजू|हाफ\\s*स्लीव'), 'short'],
];
const LENGTHS: Array<[RegExp, DesignLength]> = [
  [W('crop|chhota\\s*blouse|छोटा'), 'crop'], [W('ankle|takhne|टखने|एड़ी'), 'ankle'], [W('calf|pindli|पिंडली'), 'calf'],
  [W('knee|ghutne|घुटने'), 'knee'], [W('\\bhip\\b|kamar\\s*tak|short\\s*kurt'), 'hip'], [W('long\\s*blouse|lamba\\s*blouse|लंबा'), 'long'],
];
const IS_BACK = W('\\b(peeche|pichhe|piche|back)\\b|पीछे|पिछले');
const NEGATE = W('\\b(no|nahi|mat|without|bina)\\b|नहीं|बिना');
export interface DesignParse { spec: DesignSpec; changed: DesignKey[] }
export function parseDesignWords(text: string, prev?: DesignSpec | null): DesignParse {
  const t = String(text || '');
  let g: DesignGarment | null = /\b(kurta|kurti|kameez)\b|कुर्ता|कुर्ती/i.test(t) ? 'kurta' : /\b(blouse|choli)\b|ब्लाउज|चोली/i.test(t) ? 'blouse' : null;
  const base = prev ? cleanDesign(prev) : defaultDesign(g || 'blouse');
  const spec: DesignSpec = g && g !== base.garment ? { ...defaultDesign(g), ...pickShared(base) } : { ...base };
  const changed = new Set<DesignKey>(); if (g && (!prev || g !== prev.garment)) changed.add('garment');
  const set = <K extends DesignKey>(k: K, v: DesignSpec[K]) => { if (spec[k] !== v || !prev) { spec[k] = v; changed.add(k); } };
  for (const clause of t.split(/[,.;!?]|\b(?:aur|and|also|phir|then)\b|और|तथा/i).map((c) => c.trim()).filter(Boolean)) {
    const back = IS_BACK.test(clause);
    const neg = NEGATE.test(clause);
    const neckWord = /neck|gala|गला|नेक|cut|\bu\b|\bv\b|boat|sweetheart|square|keyhole|round|gol|गोल|deep|gehra|गहरा/i.test(clause);
    if (back && neckWord) { const hit = BACK_NECK.find(([rx]) => rx.test(clause)); if (hit) set('neckBack', hit[1]); }
    else if (neckWord) { const hit = FRONT_NECK.find(([rx]) => rx.test(clause)); if (hit) set('neckFront', hit[1]); }
    const sl = SLEEVES.find(([rx]) => rx.test(clause)); if (sl) set('sleeve', sl[1]);
    if (/puff|phool|फूल|पफ/i.test(clause)) set('sleeveStyle', 'puff');
    else if (/\bbell\b|bel\b|घंटी|बेल/i.test(clause)) set('sleeveStyle', 'bell');
    const ln = LENGTHS.find(([rx]) => rx.test(clause));
    if (ln && (spec.garment === 'blouse' ? BLOUSE_LEN : KURTA_LEN).includes(ln[1])) set('length', ln[1]);
    if (/dori|doriyan|tie|tassel|latkan|डोरी|लटकन/i.test(clause)) set('dori', !neg);
    if (/piping|pipping|पाइपिंग/i.test(clause)) set('piping', !neg);
    if (/lining|astar|अस्तर|लाइनिंग/i.test(clause)) set('lining', !neg);
    if (/princess|प्रिंसेस/i.test(clause)) set('princess', !neg);
    if (/slit|chaak|chak|चाक|कट\s*साइड/i.test(clause)) set('slit', !neg);
    if (/zip|chain|zipper|ज़िप|जिप|चेन/i.test(clause)) set('opening', /side|bagal|साइड|बगल/i.test(clause) ? 'side_zip' : 'back_zip');
    else if (/hook|button|हुक|बटन/i.test(clause)) set('opening', back ? 'back_hooks' : 'front_hooks');
  }
  const clean = cleanDesign(spec);
  return { spec: clean, changed: [...changed].filter((k) => clean[k] === spec[k]) };
}
const pickShared = (s: DesignSpec): Partial<DesignSpec> => ({ neckFront: s.neckFront, neckBack: s.neckBack, sleeveStyle: s.sleeveStyle, dori: s.dori, piping: s.piping, princess: s.princess });

// ── words for the spec, in four languages (kn/mr: short, plain) ──────────────────────────────────────────────────
const NAMES: Record<DesignLang, Record<string, string>> = {
  en: {
    blouse: 'Blouse', kurta: 'Kurta', 'nf.round': 'Round neck', 'nf.boat': 'Boat neck', 'nf.v': 'V neck', 'nf.sweetheart': 'Sweetheart neck', 'nf.square': 'Square neck', 'nf.high': 'High neck',
    'nb.round': 'Round back', 'nb.deep_u': 'Deep U back', 'nb.deep_v': 'Deep V back', 'nb.boat': 'Boat back', 'nb.square': 'Square back', 'nb.keyhole': 'Keyhole back',
    'sl.sleeveless': 'Sleeveless', 'sl.cap': 'Cap sleeves', 'sl.short': 'Short sleeves', 'sl.elbow': 'Elbow sleeves', 'sl.three_quarter': 'Three-quarter sleeves', 'sl.full': 'Full sleeves',
    'ss.puff': 'puff', 'ss.bell': 'bell', 'ln.crop': 'Crop length', 'ln.regular': 'Regular length', 'ln.long': 'Long length', 'ln.hip': 'Hip length', 'ln.knee': 'Knee length', 'ln.calf': 'Calf length', 'ln.ankle': 'Ankle length',
    'op.front_hooks': 'Hooks in front', 'op.back_hooks': 'Hooks at the back', 'op.back_zip': 'Zip at the back', 'op.side_zip': 'Zip at the side',
    dori: 'Back tie (dori)', piping: 'Piping', lining: 'Lining', princess: 'Princess cut', slit: 'Side slits',
  },
  hi: {
    blouse: 'Blouse', kurta: 'Kurta', 'nf.round': 'Gol gala', 'nf.boat': 'Boat gala', 'nf.v': 'V gala', 'nf.sweetheart': 'Sweetheart gala', 'nf.square': 'Chaukor gala', 'nf.high': 'Band gala',
    'nb.round': 'Peeche gol gala', 'nb.deep_u': 'Peeche gehra U', 'nb.deep_v': 'Peeche gehra V', 'nb.boat': 'Peeche boat gala', 'nb.square': 'Peeche chaukor gala', 'nb.keyhole': 'Peeche keyhole',
    'sl.sleeveless': 'Bina baju', 'sl.cap': 'Cap baju', 'sl.short': 'Chhoti baju', 'sl.elbow': 'Kohni tak baju', 'sl.three_quarter': 'Teen-chauthai baju', 'sl.full': 'Poori baju',
    'ss.puff': 'puff', 'ss.bell': 'bell', 'ln.crop': 'Chhoti lambai', 'ln.regular': 'Aam lambai', 'ln.long': 'Lambi lambai', 'ln.hip': 'Hip tak', 'ln.knee': 'Ghutne tak', 'ln.calf': 'Pindli tak', 'ln.ankle': 'Takhne tak',
    'op.front_hooks': 'Aage hook', 'op.back_hooks': 'Peeche hook', 'op.back_zip': 'Peeche zip', 'op.side_zip': 'Bagal mein zip',
    dori: 'Peeche dori', piping: 'Piping', lining: 'Astar', princess: 'Princess cut', slit: 'Bagal mein chaak',
  },
  kn: {
    blouse: 'ಬ್ಲೌಸ್', kurta: 'ಕುರ್ತಾ', 'nf.round': 'ದುಂಡು ಕುತ್ತಿಗೆ', 'nf.boat': 'ಬೋಟ್ ಕುತ್ತಿಗೆ', 'nf.v': 'ವಿ ಕುತ್ತಿಗೆ', 'nf.sweetheart': 'ಸ್ವೀಟ್‌ಹಾರ್ಟ್ ಕುತ್ತಿಗೆ', 'nf.square': 'ಚೌಕ ಕುತ್ತಿಗೆ', 'nf.high': 'ಎತ್ತರದ ಕುತ್ತಿಗೆ',
    'nb.round': 'ಹಿಂದೆ ದುಂಡು', 'nb.deep_u': 'ಹಿಂದೆ ಆಳವಾದ ಯು', 'nb.deep_v': 'ಹಿಂದೆ ಆಳವಾದ ವಿ', 'nb.boat': 'ಹಿಂದೆ ಬೋಟ್', 'nb.square': 'ಹಿಂದೆ ಚೌಕ', 'nb.keyhole': 'ಹಿಂದೆ ಕೀಹೋಲ್',
    'sl.sleeveless': 'ತೋಳಿಲ್ಲ', 'sl.cap': 'ಕ್ಯಾಪ್ ತೋಳು', 'sl.short': 'ಚಿಕ್ಕ ತೋಳು', 'sl.elbow': 'ಮೊಣಕೈ ತೋಳು', 'sl.three_quarter': 'ಮುಕ್ಕಾಲು ತೋಳು', 'sl.full': 'ಪೂರ್ಣ ತೋಳು',
    'ss.puff': 'ಪಫ್', 'ss.bell': 'ಬೆಲ್', 'ln.crop': 'ಚಿಕ್ಕ ಉದ್ದ', 'ln.regular': 'ಸಾಮಾನ್ಯ ಉದ್ದ', 'ln.long': 'ಉದ್ದ', 'ln.hip': 'ಸೊಂಟದವರೆಗೆ', 'ln.knee': 'ಮೊಣಕಾಲಿನವರೆಗೆ', 'ln.calf': 'ಮೀನಖಂಡದವರೆಗೆ', 'ln.ankle': 'ಪಾದದವರೆಗೆ',
    'op.front_hooks': 'ಮುಂದೆ ಹುಕ್', 'op.back_hooks': 'ಹಿಂದೆ ಹುಕ್', 'op.back_zip': 'ಹಿಂದೆ ಜಿಪ್', 'op.side_zip': 'ಬದಿಯಲ್ಲಿ ಜಿಪ್',
    dori: 'ಹಿಂದೆ ದಾರ', piping: 'ಪೈಪಿಂಗ್', lining: 'ಲೈನಿಂಗ್', princess: 'ಪ್ರಿನ್ಸೆಸ್ ಕಟ್', slit: 'ಬದಿ ಸೀಳು',
  },
  mr: {
    blouse: 'ब्लाउज', kurta: 'कुर्ता', 'nf.round': 'गोल गळा', 'nf.boat': 'बोट गळा', 'nf.v': 'व्ही गळा', 'nf.sweetheart': 'स्वीटहार्ट गळा', 'nf.square': 'चौकोनी गळा', 'nf.high': 'उंच गळा',
    'nb.round': 'मागे गोल', 'nb.deep_u': 'मागे खोल यू', 'nb.deep_v': 'मागे खोल व्ही', 'nb.boat': 'मागे बोट', 'nb.square': 'मागे चौकोनी', 'nb.keyhole': 'मागे कीहोल',
    'sl.sleeveless': 'बिन बाही', 'sl.cap': 'कॅप बाही', 'sl.short': 'लहान बाही', 'sl.elbow': 'कोपरापर्यंत बाही', 'sl.three_quarter': 'पाऊण बाही', 'sl.full': 'पूर्ण बाही',
    'ss.puff': 'पफ', 'ss.bell': 'बेल', 'ln.crop': 'लहान लांबी', 'ln.regular': 'नेहमीची लांबी', 'ln.long': 'लांब', 'ln.hip': 'कंबरेपर्यंत', 'ln.knee': 'गुडघ्यापर्यंत', 'ln.calf': 'पोटरीपर्यंत', 'ln.ankle': 'घोट्यापर्यंत',
    'op.front_hooks': 'पुढे हुक', 'op.back_hooks': 'मागे हुक', 'op.back_zip': 'मागे झिप', 'op.side_zip': 'बाजूला झिप',
    dori: 'मागे दोरी', piping: 'पायपिंग', lining: 'अस्तर', princess: 'प्रिन्सेस कट', slit: 'बाजूला चीर',
  },
};
// Hindi in Devanagari: the customer's own design page (the owner's app keeps Roman Hindi)
const HI_DEVA: Record<string, string> = {
  blouse: 'ब्लाउज़', kurta: 'कुर्ता', 'nf.round': 'गोल गला', 'nf.boat': 'बोट गला', 'nf.v': 'वी गला', 'nf.sweetheart': 'स्वीटहार्ट गला', 'nf.square': 'चौकोर गला', 'nf.high': 'बंद गला',
  'nb.round': 'पीछे गोल गला', 'nb.deep_u': 'पीछे गहरा यू', 'nb.deep_v': 'पीछे गहरा वी', 'nb.boat': 'पीछे बोट गला', 'nb.square': 'पीछे चौकोर गला', 'nb.keyhole': 'पीछे की-होल',
  'sl.sleeveless': 'बिना बाजू', 'sl.cap': 'कैप बाजू', 'sl.short': 'छोटी बाजू', 'sl.elbow': 'कोहनी तक बाजू', 'sl.three_quarter': 'तीन-चौथाई बाजू', 'sl.full': 'पूरी बाजू',
  'ss.puff': 'पफ़', 'ss.bell': 'बेल', 'ln.crop': 'छोटी लंबाई', 'ln.regular': 'आम लंबाई', 'ln.long': 'लंबी लंबाई', 'ln.hip': 'हिप तक', 'ln.knee': 'घुटने तक', 'ln.calf': 'पिंडली तक', 'ln.ankle': 'टखने तक',
  'op.front_hooks': 'आगे हुक', 'op.back_hooks': 'पीछे हुक', 'op.back_zip': 'पीछे ज़िप', 'op.side_zip': 'बगल में ज़िप',
  dori: 'पीछे डोरी', piping: 'पाइपिंग', lining: 'अस्तर', princess: 'प्रिंसेस कट', slit: 'बगल में चाक',
};
/** The fixed choices of each field (for the screen's pickers); the lengths depend on the garment. */
export function designChoices(g: DesignGarment): Record<'garment' | 'neckFront' | 'neckBack' | 'sleeve' | 'sleeveStyle' | 'length' | 'opening', readonly string[]> {
  return { garment: ENUMS.garment, neckFront: ENUMS.neckFront, neckBack: ENUMS.neckBack, sleeve: ENUMS.sleeve, sleeveStyle: ENUMS.sleeveStyle, length: g === 'blouse' ? BLOUSE_LEN : KURTA_LEN, opening: ENUMS.opening };
}
const FIELD_PREFIX: Record<string, string> = { neckFront: 'nf.', neckBack: 'nb.', sleeve: 'sl.', sleeveStyle: 'ss.', length: 'ln.', opening: 'op.', garment: '' };
const PLAIN: Record<DesignLang, string> = { en: 'Plain', hi: 'Saada', kn: 'ಸಾದಾ', mr: 'साधा' };
/** The name of one choice of a field (or a yes/no extra such as "dori") in a language. */
export function designName(field: string, value: string | null, lang: DesignLang): string {
  const N = NAMES[lang] || NAMES.en;
  if (value == null) return N[field] ?? field;
  if (field === 'sleeveStyle' && value === 'plain') return PLAIN[lang] || PLAIN.en;
  const k = `${FIELD_PREFIX[field] ?? ''}${value}`;
  const n = N[k] ?? NAMES.en[k] ?? value;
  return field === 'sleeveStyle' ? n.charAt(0).toUpperCase() + n.slice(1) : n;
}
/** The spec as short lines (what the chips and the customer page show); script 'deva' = Hindi in Devanagari. */
export function designLines(spec: DesignSpec, lang: DesignLang, script: 'roman' | 'deva' = 'roman'): string[] {
  const N = lang === 'hi' && script === 'deva' ? HI_DEVA : NAMES[lang] || NAMES.en; const s = cleanDesign(spec);
  const sleeve = N[`sl.${s.sleeve}`] + (s.sleeveStyle !== 'plain' && s.sleeve !== 'sleeveless' ? ` (${N[`ss.${s.sleeveStyle}`]})` : '');
  const out = [N[s.garment], N[`nf.${s.neckFront}`], N[`nb.${s.neckBack}`], sleeve, N[`ln.${s.length}`], N[`op.${s.opening}`]];
  for (const k of ['dori', 'piping', 'lining', 'princess', 'slit'] as const) if (s[k]) out.push(N[k]);
  return out;
}
/** One spoken sentence (en / Roman Hindi). */
export function designLine(spec: DesignSpec, lang: 'en' | 'hi'): string {
  const parts = designLines(spec, lang);
  return lang === 'en' ? `${parts.join(', ')}. Shall I send it to the customer to approve?` : `${parts.join(', ')}. Grahak ko pakka karne bhejoon?`;
}

// ── the sketch: flat, symmetric, black line on white; front and back views drawn by code ────────────────────────────
const LEN_Y: Record<DesignLength, number> = { crop: 124, regular: 146, long: 170, hip: 206, knee: 258, calf: 298, ankle: 334 };
const SLEEVE_LEN: Record<SleeveLen, number> = { sleeveless: 0, cap: 20, short: 42, elbow: 80, three_quarter: 108, full: 138 };
const r1 = (n: number) => Math.round(n * 10) / 10;
const P = (x: number, y: number) => `${r1(x)},${r1(y)}`;
/** half-width of the neckline at the shoulder seam, per shape */
const NECK_HALF: Record<string, number> = { round: 25, boat: 38, v: 25, sweetheart: 27, square: 25, high: 16, deep_u: 27, deep_v: 25, keyhole: 22 };
function neckPath(view: 'front' | 'back', s: DesignSpec): string {
  const kind = view === 'front' ? s.neckFront : s.neckBack; const h = NECK_HALF[kind] ?? 25; const L = 100 - h, R = 100 + h; const y = 37;
  switch (kind) {
    case 'boat': return `M${L},${y} Q100,${y + 16} ${R},${y}`;
    case 'v': return `M${L},${y} L100,${y + 50} L${R},${y}`;
    case 'sweetheart': return `M${L},${y} L${L + 2},${y + 24} Q${L + 13},${y + 42} 100,${y + 28} Q${R - 13},${y + 42} ${R - 2},${y + 24} L${R},${y}`;
    case 'square': return view === 'front' ? `M${L},${y} L${L},${y + 34} L${R},${y + 34} L${R},${y}` : `M${L},${y} L${L},${y + 54} L${R},${y + 54} L${R},${y}`;
    case 'high': return `M${L},${y} L${L},${y - 11} Q100,${y - 6} ${R},${y - 11} L${R},${y} Q100,${y + 7} ${L},${y}`;
    case 'deep_u': return `M${L},${y} Q${L - 2},${y + 88} 100,${y + 90} Q${R + 2},${y + 88} ${R},${y}`;
    case 'deep_v': return `M${L},${y} L100,${y + 84} L${R},${y}`;
    case 'keyhole': return `M${L},${y} Q100,${y + 14} ${R},${y} M100,${y + 11} Q${100 - 11},${y + 26} 100,${y + 42} Q${100 + 11},${y + 26} 100,${y + 11}`;
    default: return view === 'front' ? `M${L},${y} Q100,${y + 36} ${R},${y}` : `M${L},${y} Q100,${y + 20} ${R},${y}`;
  }
}
/** the depth the neckline reaches (for where hooks, zips and the dori start) */
const neckBottom = (view: 'front' | 'back', s: DesignSpec) => {
  const k = view === 'front' ? s.neckFront : s.neckBack;
  return 37 + ({ round: view === 'front' ? 27 : 15, boat: 12, v: 50, sweetheart: 36, square: view === 'front' ? 34 : 54, high: 4, deep_u: 90, deep_v: 84, keyhole: 42 } as Record<string, number>)[k];
};
function sleeveShapes(s: DesignSpec, S: [number, number], U: [number, number], side: -1 | 1): string[] {
  const L = SLEEVE_LEN[s.sleeve];
  const a = s.sleeve === 'cap' ? 0.75 : s.sleeve === 'short' ? 0.55 : s.sleeve === 'elbow' ? 0.36 : 0.24; // hangs out and down
  const d = [side * Math.sin(a), Math.cos(a)]; const n = [-side * Math.cos(a), Math.sin(a)]; // n: from the outer edge towards the body
  const bell = s.sleeveStyle === 'bell'; const puff = s.sleeveStyle === 'puff';
  const w = s.sleeve === 'cap' ? 26 : bell ? 34 : s.sleeve === 'short' ? 22 : 17;
  const flare = bell ? 8 : 0;
  const E1 = [S[0] + d[0] * L - n[0] * flare, S[1] + d[1] * L - n[1] * flare];
  const E2 = [E1[0] + n[0] * w, E1[1] + n[1] * w];
  const top = puff ? `Q${P(S[0] + d[0] * L * 0.3 - n[0] * 13, S[1] + d[1] * L * 0.3 - n[1] * 13)} ${P(E1[0], E1[1])}` : `L${P(E1[0], E1[1])}`;
  const out = [`M${P(S[0], S[1])} ${top} L${P(E2[0], E2[1])} L${P(U[0], U[1])}`];
  if (puff) out.push(`M${P(S[0] + d[0] * 6 + n[0] * 4, S[1] + d[1] * 6 + n[1] * 4)} l${r1(d[0] * 9)},${r1(d[1] * 9)} M${P(S[0] + d[0] * 6 + n[0] * 12, S[1] + d[1] * 6 + n[1] * 12)} l${r1(d[0] * 8)},${r1(d[1] * 8)}`);
  if (bell) out.push(`M${P(E1[0] + n[0] * w * 0.33, E1[1] + n[1] * w * 0.33)} l${r1(-d[0] * 16)},${r1(-d[1] * 16)} M${P(E1[0] + n[0] * w * 0.66, E1[1] + n[1] * w * 0.66)} l${r1(-d[0] * 16)},${r1(-d[1] * 16)}`);
  return out;
}
export interface SketchOpts { accent?: string; ink?: string; paper?: string }
/** SVG text of one view. Only fixed shapes and numbers go in; no customer text is ever placed in the SVG. */
export function designSketchSvg(specIn: DesignSpec, view: 'front' | 'back', o: SketchOpts = {}): string {
  const s = cleanDesign(specIn); const ink = o.ink || '#1f2937'; const acc = o.accent || '#ea580c'; const paper = o.paper || '#ffffff';
  const H = LEN_Y[s.length]; const kurta = s.garment === 'kurta'; const vbH = Math.max(200, H + 22);
  const sleeveless = s.sleeve === 'sleeveless';
  const nh = NECK_HALF[view === 'front' ? s.neckFront : s.neckBack] ?? 25;
  const SL: [number, number] = sleeveless ? [Math.min(66, 100 - nh - 6), 39] : [54, 42]; const UL: [number, number] = [58, 86];
  const SR: [number, number] = [200 - SL[0], SL[1]]; const UR: [number, number] = [200 - UL[0], UL[1]];
  const waistX = kurta ? 64 : 66; const hemX = kurta ? (s.length === 'hip' ? 60 : 54) : 65;
  const side = kurta
    ? `M${P(UL[0], UL[1])} Q${waistX},120 ${waistX},150 Q${waistX - 2},180 ${hemX},${H} L${200 - hemX},${H} Q${200 - waistX + 2},180 ${200 - waistX},150 Q${200 - waistX},120 ${P(UR[0], UR[1])}`
    : `M${P(UL[0], UL[1])} Q${waistX - 1},${r1((UL[1] + H) / 2)} ${waistX},${H} L${200 - waistX},${H} Q${201 - waistX},${r1((UL[1] + H) / 2)} ${P(UR[0], UR[1])}`;
  const parts: string[] = [`<rect width="200" height="${vbH}" fill="${paper}"/>`, `<g fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">`];
  parts.push(`<path d="M${P(SL[0], SL[1])} L${100 - nh},37 M${100 + nh},37 L${P(SR[0], SR[1])}"/>`);
  parts.push(`<path d="${side}"/>`);
  if (sleeveless) parts.push(`<path d="M${P(SL[0], SL[1])} Q${SL[0] + 8},66 ${P(UL[0], UL[1])} M${P(SR[0], SR[1])} Q${SR[0] - 8},66 ${P(UR[0], UR[1])}"/>`);
  else for (const [S0, U0, sd] of [[SL, UL, -1], [SR, UR, 1]] as const) for (const d of sleeveShapes(s, S0, U0, sd)) parts.push(`<path d="${d}"/>`);
  parts.push(`<path d="${neckPath(view, s)}"/>`);
  if (s.piping) parts.push(`<path d="${neckPath(view, s)}" stroke="${acc}" stroke-width="3" opacity="0.6" transform="translate(0,1.8)"/>`);
  if (s.princess) parts.push(`<path d="M${UL[0] + 6},66 Q82,${r1(H * 0.62)} 82,${H} M${UR[0] - 6},66 Q118,${r1(H * 0.62)} 118,${H}" stroke-width="1"/>`);
  else if (!kurta) parts.push(`<path d="M80,${H} L84,${r1(H - 22)} L88,${H} M112,${H} L116,${r1(H - 22)} L120,${H}" stroke-width="1"/>`);
  if (kurta && s.slit) parts.push(`<path d="M${hemX + 1},${H} L${hemX + 3},${H - 36} M${199 - hemX},${H} L${197 - hemX},${H - 36}" stroke-width="1.3"/>`);
  const nb = neckBottom(view, s);
  if (view === 'front' && s.opening === 'front_hooks') parts.push(`<path d="M100,${nb + 4} L100,${H - 2}" stroke-dasharray="0.5 7" stroke-width="2.6"/>`);
  if (view === 'back' && s.opening === 'back_hooks') parts.push(`<path d="M100,${nb + 4} L100,${H - 2}" stroke-dasharray="0.5 7" stroke-width="2.6"/>`);
  if (view === 'back' && s.opening === 'back_zip') parts.push(`<path d="M100,${nb + 2} L100,${Math.min(H - 2, nb + 70)}" stroke-dasharray="2.5 1.5" stroke-width="2.2"/>`);
  if (s.opening === 'side_zip') { const x = view === 'front' ? 199 - waistX : waistX + 1; const y0 = kurta ? 152 : r1(UL[1] + 14); parts.push(`<path d="M${x},${y0} L${x},${r1(Math.min(H - 6, y0 + 40))}" stroke-dasharray="2.5 1.5" stroke-width="2.2"/>`); }
  parts.push('</g>');
  if (view === 'back' && s.dori) {
    const y = nb - 4;
    parts.push(`<g fill="none" stroke="${acc}" stroke-width="1.7" stroke-linecap="round"><path d="M${100 - nh + 6},${y - 2} Q${100 - 6},${y + 5} 100,${y + 2} Q${100 + 6},${y + 5} ${100 + nh - 6},${y - 2}"/><path d="M100,${y + 2} Q96,${y + 24} 92,${y + 42} M100,${y + 2} Q104,${y + 24} 108,${y + 42}"/></g>`);
    parts.push(`<g fill="${acc}"><circle cx="92" cy="${y + 45}" r="3.2"/><circle cx="108" cy="${y + 45}" r="3.2"/></g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 ${vbH}" role="img">${parts.join('')}</svg>`;
}
