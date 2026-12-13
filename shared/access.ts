// shared/access.ts — "Anyone can run a shop": Blindfold Mode, Deaf Mode, Sign Speak, Head Control, No-Text Mode.
// What each mode is called, how the owner turns it on or off by voice (or a caretaker by tap), and the fixed lines.
// The modes change how the app is shown and heard on this device; they never write anything.
export type AccessMode = 'blindfold' | 'deaf' | 'signspeak' | 'headcontrol' | 'notext';
export const ACCESS_MODES: AccessMode[] = ['blindfold', 'deaf', 'signspeak', 'headcontrol', 'notext'];
export const ACCESS_NAMES: Record<AccessMode, { en: string; hi: string }> = {
  blindfold: { en: 'Blindfold Mode', hi: 'Blindfold Mode' }, deaf: { en: 'Deaf Mode', hi: 'Deaf Mode' },
  signspeak: { en: 'Sign Speak', hi: 'Sign Speak' }, headcontrol: { en: 'Head Control', hi: 'Head Control' }, notext: { en: 'No-Text Mode', hi: 'No-Text Mode' },
};
export const ACCESS_LINES: Record<AccessMode, { en: string; hi: string }> = {
  blindfold: { en: 'Every screen is read aloud; the camera tells you which note you are holding; change is worked out for you.', hi: 'Har screen bolkar sunai deti hai; camera batata hai kaunsa note hai; wapas kitna dena hai, code batata hai.' },
  deaf: { en: 'What the customer says shows as big captions; what you type is said aloud; alerts flash and vibrate.', hi: 'Grahak ki baat bade akshar mein dikhti hai; aap likhte hain, phone bolta hai; alert chamakte aur kaanpte hain.' },
  signspeak: { en: 'Show numbers and signs with your hand; the phone says them aloud in the customer\'s language.', hi: 'Haath se number aur ishaare dikhaiye; phone grahak ki bhasha mein bolta hai.' },
  headcontrol: { en: 'Turn your head to move the pointer, close your eyes for a moment to tap, smile to say yes.', hi: 'Sir ghumaane se pointer chalta hai, aankh thodi der band karne se button dabta hai, muskaan se haan.' },
  notext: { en: 'The whole shop in pictures and voice: no reading needed.', hi: 'Poori dukaan tasveer aur awaaz mein: padhna zaroori nahi.' },
};
export function accessSaid(mode: AccessMode, on: boolean, lang: 'en' | 'hi'): string {
  const n = ACCESS_NAMES[mode][lang];
  return lang === 'en' ? `${n} ${on ? 'is on' : 'is off'}.` : `${n} ${on ? 'chalu hai' : 'band hai'}.`;
}

const MODE_WORDS: Array<[RegExp, AccessMode]> = [
  [/blind\s*fold|blindfold|blind\s*mode|aankh\s*band|ब्लाइंड|आँख\s*बंद|screen\s*reader|read\s*everything\s*aloud/i, 'blindfold'],
  // Deaf Mode only by its name: a bare "caption" / "behra" in other speech (the interpreter, an order) must not turn on the big captions
  [/\bdeaf\b|डेफ|(?:big\s*)?(?:captions?|subtitles?)\s*mode|कैप्शन\s*मोड|(?:bahra|behra)\s*mode|बहरा\s*मोड|bade\s*akshar\s*mode/i, 'deaf'],
  [/sign\s*speak|signspeak|sign\s*language|hand\s*sign|haath\s*ke\s*ishaar|इशारे|साइन/i, 'signspeak'],
  [/head\s*control|headcontrol|sir\s*se\s*chalao|हेड\s*कंट्रोल|सिर\s*से/i, 'headcontrol'],
  [/no[\s-]*text|bina\s*likhe|tasveer\s*wala|picture\s*mode|नो\s*टेक्स्ट|बिना\s*लिखे/i, 'notext'],
];
const OFF = /\b(band|off|stop|hatao|bandh|close|disable|turn\s*off|switch\s*off)\b|बंद|हटाओ/i;
const ON = /\b(chalu|on|start|shuru|kholo|enable|turn\s*on|switch\s*on|open|karo|kar\s*do|lagao)\b|चालू|शुरू|खोलो|करो/i;
/** "blindfold mode chalu karo" → { mode, on }. Needs a mode name AND an on/off word, so a plain mention does nothing. */
export function parseAccessCommand(text: string): { mode: AccessMode; on: boolean } | null {
  const t = String(text || '').trim();
  if (t.length > 80) return null;
  const hit = MODE_WORDS.find(([rx]) => rx.test(t));
  if (!hit) return null;
  if (OFF.test(t)) return { mode: hit[1], on: false };
  if (ON.test(t) || /mode$/i.test(t)) return { mode: hit[1], on: true };
  return null;
}

/** Typed or spoken phrases for the new screens, answered by code even with no model (same tools Gemini calls). */
export type NewFeatureCmd = 'smart_cut' | 'design_lock' | 'picture_bill' | 'access_open' | 'note_check' | 'change_calc';
export function newFeatureCommand(text: string): NewFeatureCmd | null {
  const t = String(text || '').trim();
  if (!t || t.length > 160) return null;
  if (/smart\s*cut|स्मार्ट\s*कट|pattern\s*(?:banao|bana\s*do|draft|chahiye|nikalo)|kitna\s*kapda|how\s*much\s*(?:cloth|fabric)|cutting\s*plan|कितना\s*कपड़ा|पैटर्न/i.test(t)) return 'smart_cut';
  if (/design\s*lock|डिज़ाइन\s*लॉक|डिजाइन\s*लॉक|design\s*(?:pakka|lock|sketch|banao|draw)|sketch\s*banao/i.test(t) || /\bdesign\b.*\b(?:bhej|send)|\b(?:bhej|send)\w*\b.*\bdesign\b/i.test(t)) return 'design_lock';
  if (/picture\s*bill|photo\s*bill|tasveer\s*(?:wala\s*)?bill|पिक्चर\s*बिल|तस्वीर\s*(?:वाला\s*)?बिल/i.test(t)) return 'picture_bill';
  if (/(?:which|kaunsa|konsa|कौनसा|कौन\s*सा)\s*note|note\s*(?:pehchano|pahchano|batao|check|scan)|नोट\s*पहचानो/i.test(t)) return 'note_check';
  if (/(?:kitna|how\s*much)\s*(?:wapas|change|back|chhutta|chutta)|change\s*(?:batao|kitna)|wapas\s*kitna|कितना\s*वापस|छुट्टा/i.test(t) && /\d/.test(t)) return 'change_calc';
  if (/^(?:access|accessibility|access\s*(?:kholo|open|modes?)|sabke\s*liye\s*dukaan|एक्सेस)/i.test(t)) return 'access_open';
  return null;
}

/** A design sentence that also says "send it": who to send it to, if named ("Sunita ke liye", "Sunita ko", "to Sunita").
 *  Only proposes the send; the owner's yes in the existing gate saves it. */
const DESIGN_WORDS = /^(?:neck|gala|back|sleeve|sleeves|baju|bazu|lock|design|blouse|kurta|kurti|it|this|that|customer|grahak|usko|isko|unko|inko|ise|use|unhe|inhe|boat|puff|round|deep|lining|dori|piping|hooks?|zip)$/i;
export function designSendParts(text: string): { send: boolean; customer: string | null } {
  const t = String(text || '').trim();
  const send = /\b(?:bhej\s*do|bhejo|bhej\s*dijiye|bhejiye|bhejna|send(?:\s+it)?|send\s+to)\b|भेज/i.test(t);
  const pickName = (m: RegExpMatchArray | null) => (m && m[1] && !DESIGN_WORDS.test(m[1]) ? m[1].replace(/^./, (c) => c.toUpperCase()) : null);
  const customer = pickName(t.match(/\b(?:for|to)\s+([A-Z][a-zA-Z]{1,30})\b/))
    || pickName(t.match(/\b([A-Za-z][a-zA-Z]{1,30})(?:\s+ji)?\s+(?:ke\s*liye|ko)\b/i))
    || pickName(t.match(/([\u0900-\u097F]{2,30})(?:\s+जी)?\s+(?:के\s*लिए|को)/));
  return { send, customer };
}

// ── Sign Speak: hand landmarks → a sign (all by code, from the 21 points MediaPipe gives) ──────────────────────────
export type Lm = { x: number; y: number; z?: number };
export type HandSign = { kind: 'digit'; n: number } | { kind: 'yes' } | { kind: 'no' } | { kind: 'delete' } | { kind: 'switch' } | { kind: 'none' };
const dist = (a: Lm, b: Lm) => Math.hypot(a.x - b.x, a.y - b.y);
/** Which fingers are straight: [thumb, index, middle, ring, pinky]. Distances only, so any hand angle works. */
export function fingersUp(lm: Lm[]): boolean[] {
  if (!lm || lm.length < 21) return [false, false, false, false, false];
  const w = lm[0]; const palm = dist(w, lm[9]) || 1e-6;
  const ext = (tip: number, pip: number, mcp: number) => dist(lm[tip], w) > dist(lm[pip], w) * 1.12 && dist(lm[tip], lm[mcp]) > palm * 0.55;
  // thumb: sticks out from the palm (tip away from the index knuckle and further from the little finger than its own joint) and is straight
  const v1 = [lm[3].x - lm[2].x, lm[3].y - lm[2].y], v2 = [lm[4].x - lm[3].x, lm[4].y - lm[3].y];
  const straight = (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1])) || 1e-6) > 0.7;
  const thumb = straight && dist(lm[4], lm[5]) > palm * 0.5 && dist(lm[4], lm[17]) > dist(lm[3], lm[17]);
  return [thumb, ext(8, 6, 5), ext(12, 10, 9), ext(16, 14, 13), ext(20, 18, 17)];
}
/** One hand → one sign. Thumb only: up = yes, down = no. Little finger only: delete. Thumb + little finger: switch board. */
export function classifyHand(lm: Lm[]): HandSign {
  if (!lm || lm.length < 21) return { kind: 'none' };
  const [t, i, m, r, p] = fingersUp(lm);
  const others = [i, m, r, p].filter(Boolean).length;
  if (t && !i && !m && !r && !p) {
    const dy = lm[4].y - lm[2].y; const palm = dist(lm[0], lm[9]);
    if (dy < -palm * 0.5) return { kind: 'yes' };
    if (dy > palm * 0.5) return { kind: 'no' };
    return { kind: 'digit', n: 1 };
  }
  if (t && p && !i && !m && !r) return { kind: 'switch' };
  if (p && !t && !i && !m && !r) return { kind: 'delete' };
  if (!t && others === 0) return { kind: 'digit', n: 0 };
  if (t && others === 4) return { kind: 'digit', n: 5 };
  if (!t && i && m && r && p) return { kind: 'digit', n: 4 };
  if (i && m && r && !p) return { kind: 'digit', n: 3 };
  if (i && m && !r && !p) return { kind: 'digit', n: 2 };
  if (i && !m && !r && !p) return { kind: 'digit', n: 1 };
  return { kind: 'none' };
}
/** Two hands: the digits add up (5 + 3 = 8), so 6–9 are shown with two hands. A non-digit sign on any hand wins. */
export function classifyHands(hands: Lm[][]): HandSign {
  const signs = hands.slice(0, 2).map(classifyHand).filter((s) => s.kind !== 'none');
  if (!signs.length) return { kind: 'none' };
  const word = signs.find((s) => s.kind !== 'digit'); if (word) return word;
  const n = signs.reduce((a, s) => a + (s.kind === 'digit' ? s.n : 0), 0);
  return n <= 9 ? { kind: 'digit', n } : { kind: 'none' };
}
const signKey = (s: HandSign) => s.kind === 'digit' ? `d${s.n}` : s.kind;
export type SignEvent = { kind: 'digit'; n: number } | { kind: 'yes' } | { kind: 'no' } | { kind: 'delete' } | { kind: 'switch' };
/**
 * A sign counts once it is held steady for `holdMs`; the same sign counts again only after the hand drops out of view
 * or shows a different sign (so "5 5" is: show 5, lower the hand, show 5).
 */
export class SignComposer {
  private cur = ''; private since = 0; private fired = false; private lastSeen = 0;
  constructor(private holdMs = 650, private dropMs = 350) {}
  update(sign: HandSign, tMs: number): SignEvent | null {
    const k = signKey(sign);
    if (k === 'none') { if (tMs - this.lastSeen > this.dropMs) { this.cur = ''; this.fired = false; } return null; }
    this.lastSeen = tMs;
    if (k !== this.cur) { this.cur = k; this.since = tMs; this.fired = false; return null; }
    if (!this.fired && tMs - this.since >= this.holdMs) { this.fired = true; return sign as SignEvent; }
    return null;
  }
  progress(tMs: number): number { return !this.cur || this.fired ? 0 : Math.min(1, (tMs - this.since) / this.holdMs); }
}
export type SignLang = 'en' | 'hi' | 'kn' | 'mr';
export const SIGN_PHRASES: Record<SignLang, string[]> = {
  en: ['Please wait a minute.', 'Ready by tomorrow.', 'Thank you, come again.', 'Please pay at the counter.', 'Show me the size.'],
  hi: ['एक मिनट रुकिए।', 'कल तैयार हो जाएगा।', 'धन्यवाद, फिर आइए।', 'काउंटर पर पैसे दीजिए।', 'नाप दिखाइए।'],
  kn: ['ಒಂದು ನಿಮಿಷ ಕಾಯಿರಿ.', 'ನಾಳೆ ಸಿದ್ಧವಾಗುತ್ತದೆ.', 'ಧನ್ಯವಾದ, ಮತ್ತೆ ಬನ್ನಿ.', 'ಕೌಂಟರ್‌ನಲ್ಲಿ ಹಣ ಕೊಡಿ.', 'ಅಳತೆ ತೋರಿಸಿ.'],
  mr: ['एक मिनिट थांबा.', 'उद्या तयार होईल.', 'धन्यवाद, पुन्हा या.', 'काउंटरवर पैसे द्या.', 'माप दाखवा.'],
};
export const SIGN_WORDS: Record<SignLang, { yes: string; no: string; rupees: (n: string) => string }> = {
  en: { yes: 'Yes.', no: 'No.', rupees: (n) => `${n} rupees.` }, hi: { yes: 'हाँ।', no: 'नहीं।', rupees: (n) => `${n} रुपये।` },
  kn: { yes: 'ಹೌದು.', no: 'ಇಲ್ಲ.', rupees: (n) => `${n} ರೂಪಾಯಿ.` }, mr: { yes: 'हो.', no: 'नाही.', rupees: (n) => `${n} रुपये.` },
};

// ── Head Control: face landmarks → a pointer; eyes closed for a moment = tap; a smile held = yes ───────────────────
export interface HeadPose { yaw: number; pitch: number }
/** Nose position inside the face box, −0.5…0.5 (raw camera image: turning to your right moves the nose to the left). */
export function headPose(lm: Lm[]): HeadPose | null {
  if (!lm || lm.length < 455) return null;
  const nose = lm[1], left = lm[234], right = lm[454], top = lm[10], chin = lm[152];
  const w = right.x - left.x, h = chin.y - top.y;
  if (Math.abs(w) < 1e-4 || Math.abs(h) < 1e-4) return null;
  return { yaw: (nose.x - (left.x + right.x) / 2) / Math.abs(w), pitch: (nose.y - (top.y + chin.y) / 2) / Math.abs(h) };
}
export interface HeadCalib { yaw: number; pitch: number; gainX: number; gainY: number }
export const DEFAULT_GAIN = { gainX: 5.5, gainY: 7 };
/** Pointer position 0…1 on the screen; a small dead zone keeps it still when the head is still. */
export function headPointer(p: HeadPose, c: HeadCalib): { x: number; y: number } {
  const dz = (v: number) => (Math.abs(v) < 0.012 ? 0 : v - Math.sign(v) * 0.012);
  const x = 0.5 - dz(p.yaw - c.yaw) * c.gainX; const y = 0.5 + dz(p.pitch - c.pitch) * c.gainY;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}
export type FaceEvent = 'tap' | 'yes';
/** Eyes closed 0.45–2 s = tap (a normal blink is shorter); smile held 0.8 s = yes. Each fires once per gesture. */
export class FaceGestures {
  private closedAt = 0; private smileAt = 0; private smileFired = false;
  constructor(private blinkMin = 450, private blinkMax = 2000, private smileMs = 800) {}
  update(f: { blink: number; smile: number }, tMs: number): FaceEvent | null {
    let ev: FaceEvent | null = null;
    if (f.blink > 0.55) { if (!this.closedAt) this.closedAt = tMs; }
    else if (this.closedAt) { const d = tMs - this.closedAt; this.closedAt = 0; if (d >= this.blinkMin && d <= this.blinkMax) ev = 'tap'; }
    if (f.smile > 0.6) { if (!this.smileAt) this.smileAt = tMs; if (!this.smileFired && tMs - this.smileAt >= this.smileMs) { this.smileFired = true; ev = ev || 'yes'; } }
    else { this.smileAt = 0; this.smileFired = false; }
    return ev;
  }
  /** 0…1: how far a held blink / smile has come (for the ring on the pointer) */
  progress(tMs: number): number {
    const b = this.closedAt ? Math.min(1, (tMs - this.closedAt) / this.blinkMin) : 0;
    const s = this.smileAt && !this.smileFired ? Math.min(1, (tMs - this.smileAt) / this.smileMs) : 0;
    return Math.max(b, s);
  }
}
/** A pointer resting on the same button this long taps it (for people who cannot blink on purpose). */
export class DwellTimer {
  private key = ''; private since = 0; private fired = false;
  constructor(private ms = 1600) {}
  update(target: string | null, tMs: number): boolean {
    if (!target) { this.key = ''; this.fired = false; return false; }
    if (target !== this.key) { this.key = target; this.since = tMs; this.fired = false; return false; }
    if (!this.fired && tMs - this.since >= this.ms) { this.fired = true; return true; }
    return false;
  }
  progress(tMs: number): number { return !this.key || this.fired ? 0 : Math.min(1, (tMs - this.since) / this.ms); }
}

// ── Head Control: a calmer cursor and a reliable nod ──
/** Sensitivity 0.3…1.5 (default low, 0.6): scales how far the head moves the cursor. */
export const HEAD_SENSITIVITY_DEFAULT = 0.6;
export const clampSensitivity = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1.5, Math.max(0.3, n)) : HEAD_SENSITIVITY_DEFAULT; };
/** The cursor follows its target 60% slower than before (0.35 → 0.14 per frame), through a moving average of the last
 *  targets, and a dead zone so a small head move does not move it. Positions in screen pixels. */
export class PointerSmoother {
  private xs: number[] = []; private ys: number[] = [];
  x: number; y: number;
  constructor(x: number, y: number, private n = 6, private follow = 0.14, private deadPx = 18) { this.x = x; this.y = y; }
  update(tx: number, ty: number): { x: number; y: number } {
    this.xs.push(tx); this.ys.push(ty);
    if (this.xs.length > this.n) { this.xs.shift(); this.ys.shift(); }
    const ax = this.xs.reduce((s, v) => s + v, 0) / this.xs.length; const ay = this.ys.reduce((s, v) => s + v, 0) / this.ys.length;
    const dx = ax - this.x, dy = ay - this.y;
    if (Math.hypot(dx, dy) > this.deadPx) { this.x += dx * this.follow; this.y += dy * this.follow; }
    return { x: this.x, y: this.y };
  }
}
export type HeadGesture = 'nod' | 'shake';
/** Nod = the head goes down and comes back up within 0.9 s; shake = left and right (both sides) within 1.1 s.
 *  Poses are relative to the calibrated centre. One gesture = one action: a 1.2 s cooldown after each. */
export class HeadNodShake {
  private downAt = -1; private left = -1; private right = -1; private coolUntil = 0;
  constructor(private nodDown = 0.05, private nodBack = 0.02, private shakeYaw = 0.06) {}
  update(dPitch: number, dYaw: number, t: number): HeadGesture | null {
    if (t < this.coolUntil) return null;
    if (dPitch > this.nodDown && this.downAt < 0) this.downAt = t;
    if (this.downAt >= 0) {
      if (t - this.downAt > 900) this.downAt = -1;
      else if (dPitch < this.nodBack) { this.downAt = -1; this.coolUntil = t + 1200; this.left = this.right = -1; return 'nod'; }
    }
    if (dYaw < -this.shakeYaw) this.left = t;
    if (dYaw > this.shakeYaw) this.right = t;
    if (this.left >= 0 && this.right >= 0) {
      if (Math.abs(this.left - this.right) < 1100 && Math.abs(dYaw) < this.shakeYaw) { this.left = this.right = -1; this.downAt = -1; this.coolUntil = t + 1200; return 'shake'; }
      if (t - Math.min(this.left, this.right) > 1100) { if (this.left < this.right) this.left = -1; else this.right = -1; }
    }
    return null;
  }
}
/** True only when the words ask to turn Deaf Mode ON by name ("deaf mode on", "डेफ मोड चालू करो"). The big caption
 *  overlay follows Deaf Mode alone, so a model's access_mode call turns it on only when the owner said this. */
export function asksDeafOn(text: string): boolean { const a = parseAccessCommand(text); return Boolean(a && a.mode === 'deaf' && a.on); }
