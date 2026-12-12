// shared/commandLive.ts — the Command Center's Gemini Live session (pure; no browser or server imports).
// Gemini operates the app ONLY through tools built from the Tool Registry. Each tool call runs on the
// server through validatePlan + executePlan (writes become proposals that need the owner's "haan"); the
// browser answers the call only after the app has finished the step, with the real result.
// Languages: only those the Live API docs list (checked 10 Dec 2026, live-api/capabilities). Listed is
// not the same as tested: the report keeps the two apart.
import { toolRegistry } from './tools.js';
import { toGeminiDeclaration, type GeminiFunctionDeclaration } from './geminiTools.js';
import { numbersIn, toAsciiDigits } from './anuvaad.js';

// ── Languages ──
export interface CommandLiveLang {
  code: string;          // our short code
  live: string;          // languageCode sent to Live (code as listed in the docs table; hi/en keep -IN)
  name: string;          // English name
  native: string;        // name in its own script
  scripts: string[];     // Unicode scripts a transcript in this language may use (Latin is always allowed: romanised speech)
  reviewedUi: boolean;   // reviewed i18n strings exist (hi, en, kn, mr); others get an "unreviewed translation" badge
  names: string[];       // spoken names, for "ab Tamil mein bolo" / "reply in Tamil"
}

export const COMMAND_LANGS: CommandLiveLang[] = [
  { code: 'hi', live: 'hi-IN', name: 'Hindi', native: 'हिन्दी', scripts: ['Devanagari'], reviewedUi: true, names: ['hindi', 'हिंदी', 'हिन्दी'] },
  { code: 'en', live: 'en-IN', name: 'English', native: 'English', scripts: [], reviewedUi: true, names: ['english', 'angrezi', 'अंग्रेजी', 'इंग्लिश'] },
  { code: 'bn', live: 'bn', name: 'Bengali', native: 'বাংলা', scripts: ['Bengali'], reviewedUi: false, names: ['bengali', 'bangla', 'बंगाली', 'বাংলা'] },
  { code: 'mr', live: 'mr', name: 'Marathi', native: 'मराठी', scripts: ['Devanagari'], reviewedUi: true, names: ['marathi', 'मराठी'] },
  { code: 'te', live: 'te', name: 'Telugu', native: 'తెలుగు', scripts: ['Telugu'], reviewedUi: false, names: ['telugu', 'तेलुगु', 'తెలుగు'] },
  { code: 'ta', live: 'ta', name: 'Tamil', native: 'தமிழ்', scripts: ['Tamil'], reviewedUi: false, names: ['tamil', 'तमिल', 'தமிழ்'] },
  { code: 'gu', live: 'gu', name: 'Gujarati', native: 'ગુજરાતી', scripts: ['Gujarati'], reviewedUi: false, names: ['gujarati', 'गुजराती', 'ગુજરાતી'] },
  { code: 'kn', live: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', scripts: ['Kannada'], reviewedUi: true, names: ['kannada', 'कन्नड़', 'कन्नड', 'ಕನ್ನಡ'] },
  { code: 'ml', live: 'ml', name: 'Malayalam', native: 'മലയാളം', scripts: ['Malayalam'], reviewedUi: false, names: ['malayalam', 'मलयालम', 'മലയാളം'] },
  { code: 'or', live: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', scripts: ['Oriya'], reviewedUi: false, names: ['odia', 'oriya', 'ओड़िया', 'उड़िया', 'ଓଡ଼ିଆ'] },
  { code: 'pa', live: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', scripts: ['Gurmukhi'], reviewedUi: false, names: ['punjabi', 'पंजाबी', 'ਪੰਜਾਬੀ'] },
  { code: 'es', live: 'es', name: 'Spanish', native: 'Español', scripts: [], reviewedUi: false, names: ['spanish', 'español', 'espanol'] },
  { code: 'fr', live: 'fr', name: 'French', native: 'Français', scripts: [], reviewedUi: false, names: ['french', 'français', 'francais'] },
  { code: 'ar', live: 'ar', name: 'Arabic', native: 'العربية', scripts: ['Arabic'], reviewedUi: false, names: ['arabic', 'अरबी', 'العربية'] },
  { code: 'pt', live: 'pt-BR', name: 'Portuguese', native: 'Português', scripts: [], reviewedUi: false, names: ['portuguese', 'português', 'portugues'] },
  { code: 'ru', live: 'ru', name: 'Russian', native: 'Русский', scripts: ['Cyrillic'], reviewedUi: false, names: ['russian', 'русский'] },
  { code: 'de', live: 'de', name: 'German', native: 'Deutsch', scripts: [], reviewedUi: false, names: ['german', 'deutsch'] },
  { code: 'ja', live: 'ja', name: 'Japanese', native: '日本語', scripts: ['Hiragana', 'Katakana', 'Han'], reviewedUi: false, names: ['japanese', '日本語'] },
  { code: 'zh', live: 'zh-Hans', name: 'Chinese', native: '中文', scripts: ['Han'], reviewedUi: false, names: ['chinese', 'mandarin', '中文'] },
];
/** Languages asked for but dropped because the Live docs do not list them (none, as of 10 Dec 2026). */
export const COMMAND_LANGS_DROPPED: Array<{ code: string; reason: string }> = [];

export function liveCmdLang(code: string | null | undefined): CommandLiveLang | null {
  const c = String(code || '').toLowerCase().replace(/_/g, '-');
  return COMMAND_LANGS.find((l) => l.code === c || l.live.toLowerCase() === c || c.startsWith(`${l.code}-`)) || null;
}

/** "Tamil", "तमिल", "ta" → the language. */
export function liveCmdLangByLive(live: string): CommandLiveLang | null {
  return COMMAND_LANGS.find((l) => l.live === live) || null;
}

export function langByName(word: string): CommandLiveLang | null {
  const w = String(word || '').trim().toLowerCase();
  return COMMAND_LANGS.find((l) => l.names.includes(w) || l.code === w) || null;
}

/**
 * Is this transcript written in the scripts of the input language (Latin is always allowed: romanised
 * speech and English words)? Accented Hindi heard as Urdu (Arabic script) or Portuguese words in Latin
 * are not the same problem: the script check catches the first; the Live session's input language
 * (inputAudioTranscription languageCodes) narrows the second.
 */
export function transcriptFitsInput(text: string, inputCode: string): boolean {
  const lang = liveCmdLang(inputCode);
  if (!lang) return false;
  const allowed = ['Latin', ...lang.scripts];
  for (const ch of text.match(/\p{L}/gu) || []) {
    if (!allowed.some((s) => new RegExp(`\\p{Script=${s}}`, 'u').test(ch))) return false;
  }
  return true;
}

/**
 * Gemini-only app language: ONE setting (appLanguage) for the screen and her voice. She understands any of these
 * (and Hinglish) whatever the app language is; speech in any other script is never run.
 */
export const APP_UNDERSTOOD_LANGS = ['hi', 'en', 'kn', 'mr', 'ta'] as const;
export function transcriptFitsAny(text: string, codes: readonly string[]): boolean {
  return codes.some((c) => transcriptFitsInput(text, c));
}
/** Her confirmation after an app-language switch, in the NEW language (kn, mr, ta lines: unreviewed translations). */
export function appLangSwitchLine(code: string): string {
  const L: Record<string, string> = {
    hi: 'Theek hai, ab Hindi mein baat karte hain.',
    en: 'Okay, English from now on.',
    kn: 'ಸರಿ, ಈಗ ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡೋಣ.',
    mr: 'ठीक आहे, आता मराठीत बोलूया.',
    ta: 'சரி, இனி தமிழில் பேசலாம்.',
  };
  return L[code] || L.en;
}

// ── Language switch by voice (local fast path; Gemini can also call set_language) ──
export interface LangSwitch { input?: string; reply?: string; screen?: string }

const NAME_ALT = () => COMMAND_LANGS.flatMap((l) => l.names).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

export function parseLanguageSwitch(text: string): LangSwitch | null {
  const t = String(text || '').toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const names = NAME_ALT();
  const out: LangSwitch = {};
  // screen: "screen hindi mein karo", "screen in english", "screen ko tamil karo"
  let m = t.match(new RegExp(`(?:screen|स्क्रीन)(?: ko)?(?: in)? (${names})(?: mein| में| me)?(?: karo| kar do| कर दो| करो)?`, 'u'))
    || t.match(new RegExp(`(${names}) (?:mein|में|me) screen`, 'u'));
  if (m) out.screen = langByName(m[1])!.code;
  // input: "main tamil mein bolunga", "i will speak tamil", "input tamil"
  m = t.match(new RegExp(`(?:input|main|मैं) (${names})(?: mein| में)? (?:bolunga|bolungi|bolta|bolti|बोलूंगा|बोलूंगी)`, 'u'))
    || t.match(new RegExp(`i (?:will |'ll )?speak (?:in )?(${names})`, 'u'))
    || t.match(new RegExp(`^input (?:language )?(${names})`, 'u'));
  if (m) out.input = langByName(m[1])!.code;
  // reply: "ab tamil mein bolo", "reply in english", "jawab hindi mein do", "speak in tamil"
  m = t.match(new RegExp(`(?:reply|answer|respond|speak|talk)(?: to me)? in (${names})`, 'u'))
    || t.match(new RegExp(`(?:jawab|javab|जवाब) (${names}) (?:mein|में|me)`, 'u'))
    || t.match(new RegExp(`(${names}) (?:mein|में|me) (?:bolo|boliye|bol|बोलो|बोलिए|jawab do|baat karo|बात करो|reply karo)(?=\s|$)`, 'u'));
  if (m) out.reply = langByName(m[1])!.code;
  return out.input || out.reply || out.screen ? out : null;
}

// ── Tools ──
/** Tools of Working features (FEATURES_CHECK.md). Each runs through validatePlan + executePlan on the server. */
export const COMMAND_LIVE_TOOLS = [
  'nav_open', 'nav_back', 'order_open',
  'read_order_lookup', 'read_balance_summary', 'read_due_this_week', 'read_order_history',
  'read_blocked_orders', 'read_risk_list', 'read_daily_hisaab', 'read_latest_customer_clip',
  'list_slips', 'search_slips', 'open_slip', 'get_slip_summary', 'latest_customer_reply', 'slip_play_clip',
  'ui_search', 'ui_scroll', 'ui_verify_record', 'ui_play_voice', 'ui_press', 'show_visual', 'search_by_meaning', 'resolve_reference', 'memory_list',
  // writes: they only PROPOSE; the existing "haan" gate saves
  'order_create', 'order_record_payment', 'order_change_date',
  'dependency_add', 'dependency_report_delay', 'spec_create', 'service_add_record', 'memory_remember', 'memory_forget', 'customer_save_phone', 'dispute_close',
  // Panch page: show a case neutrally; call the Panch (it speaks for itself and Live waits until it closes)
  'dispute_open', 'panch_start',
  // Do Zubaan, Ek Sauda: the counter interpreter (it speaks for itself; Live is paused while it is on)
  'interpreter_start',
  // Awaaz Ka Order: open the voice-note picker (the owner taps it), answer a draft's question, propose the order
  'voice_note_check', 'voice_note_answer', 'voice_note_propose', 'bill_check', 'bill_save', 'bill_message_supplier', 'bill_mark_risk', 'get_updates', 'show_qr', 'smart_cut', 'design_lock', 'design_lock_send', 'picture_bill', 'access_mode', 'note_check', 'change_calc', 'records_open', 'records_ask', 'records_export', 'worker_add', 'worker_rate_set', 'worker_log_work', 'worker_advance', 'worker_owed', 'worker_settle', 'worker_correct', 'worker_send_link',
  // WhatsApp by voice: a code-made message + preview; WhatsApp opens after the owner's yes (the owner presses send) / copies the link
  'send_to_customer', 'ui_copy_link',
] as const;

/** Tools kept out on purpose, with the FEATURES_CHECK reason. */
export const COMMAND_HIDDEN_TOOLS: Record<string, string> = {
  ui_open_whatsapp: 'Replaced by send_to_customer: the message is prepared by code and WhatsApp opens only after the owner\'s yes.',
  settings_change_brain_mode: 'Brain modes are Partly; not changed by voice from the Command Center.',
  settings_change_language: 'Replaced by set_language (input / reply / screen).',
  session_stop: 'Replaced by stop (local, under 100 ms).',
  session_help: 'The Command Center explains its features itself.',
  session_undo: 'Undo of a pending write goes through the existing "nahi".',
  payment_record: 'Duplicate of order_record_payment.',
  read_business_query: 'Duplicate of read_balance_summary.',
  nav_screen: 'Duplicate of nav_open.',
  nav_home: 'Duplicate of nav_open.',
  nav_row: 'Rows are opened with order_open.',
  get_slip: 'Covered by open_slip.',
  dispute_propose: 'Dispute Twin is not ready by voice: this tool only opens the screen and records nothing, so it is not given to Gemini.',
};

/** Tools handled in the browser only (no server call, no data change). */
export const COMMAND_CLIENT_TOOLS = ['open_command_center', 'exit_command_center', 'set_language', 'stop', 'end_session', 'report_owner_reply', 'read_screen'] as const;
/** Client tools that still run while a write waits for the owner's yes (everything else gets WAITING_FOR_OWNER). */
export const TOOLS_ALLOWED_WHILE_HOLDING = ['report_owner_reply', 'stop', 'end_session', 'read_screen'] as const;
export type CommandClientTool = (typeof COMMAND_CLIENT_TOOLS)[number];

export function isCommandClientTool(name: string): name is CommandClientTool {
  return (COMMAND_CLIENT_TOOLS as readonly string[]).includes(name);
}
export function isCommandServerTool(name: string): boolean {
  return (COMMAND_LIVE_TOOLS as readonly string[]).includes(name);
}

export type LiveDeclaration = GeminiFunctionDeclaration & { behavior: 'BLOCKING' | 'NON_BLOCKING' };

/**
 * Reads and page moves that may run while she keeps talking ("Ravi ka order khol rahi hoon…"): NON_BLOCKING, their
 * result comes back with scheduling WHEN_IDLE (she says it when she is done with the current sentence). Writes,
 * ui_press, report_owner_reply, stop, end_session and set_language stay BLOCKING: she waits for the app's real result.
 */
export const NON_BLOCKING_TOOLS = [
  'nav_open', 'nav_back', 'order_open',
  'read_order_lookup', 'read_balance_summary', 'read_due_this_week', 'read_order_history',
  'read_blocked_orders', 'read_risk_list', 'read_daily_hisaab', 'read_latest_customer_clip',
  'list_slips', 'search_slips', 'open_slip', 'get_slip_summary', 'latest_customer_reply', 'slip_play_clip',
  'ui_search', 'ui_scroll', 'read_screen', 'show_visual', 'search_by_meaning', 'resolve_reference', 'memory_list',
] as const;

/** Function declarations for the Live setup. BLOCKING: the model waits for the app's real result; with asyncReads the
 *  NON_BLOCKING_TOOLS let her keep talking while they run. */
export function commandToolDeclarations(asyncReads = false): LiveDeclaration[] {
  const nb = (d: LiveDeclaration): LiveDeclaration => (asyncReads && (NON_BLOCKING_TOOLS as readonly string[]).includes(d.name) ? { ...d, behavior: 'NON_BLOCKING' } : d);
  return commandToolDeclarationsBlocking().map(nb);
}

function commandToolDeclarationsBlocking(): LiveDeclaration[] {
  const langCodes = COMMAND_LANGS.map((l) => l.code);
  const fromRegistry = COMMAND_LIVE_TOOLS.map((name) => {
    const t = toolRegistry.get(name);
    if (!t) throw new Error(`commandToolDeclarations: ${name} is not in the Tool Registry`);
    return { ...toGeminiDeclaration(t), behavior: 'BLOCKING' as const };
  });
  const client: LiveDeclaration[] = [
    { name: 'open_command_center', description: 'Open the full-screen Command Center. [runs now]', behavior: 'BLOCKING' },
    { name: 'exit_command_center', description: 'Leave the Command Center and go back to the screen the owner was on. [runs now]', behavior: 'BLOCKING' },
    {
      name: 'set_language',
      description: 'Change a language: input = what the owner speaks, reply = what Zubaan speaks, screen = screen text. Give only the ones the owner asked to change. [runs now]',
      behavior: 'BLOCKING',
      parameters: {
        type: 'OBJECT',
        properties: {
          input: { type: 'STRING', enum: langCodes, description: 'Language the owner will speak' },
          reply: { type: 'STRING', enum: langCodes, description: 'Language Zubaan replies in' },
          screen: { type: 'STRING', enum: langCodes, description: 'Language of the screen text' },
        },
      },
    },
    { name: 'stop', description: 'Stop speaking at once (the owner said ruko / stop / bas). [runs now]', behavior: 'BLOCKING' },
    { name: 'end_session', description: 'End the voice session and close the mic (the owner said "bas, band karo", "stop listening"). [runs now]', behavior: 'BLOCKING' },
    {
      name: 'report_owner_reply',
      description: 'A write is waiting for the owner\'s yes and the owner just answered the read-back. Report what they meant; the app checks their exact words itself and saves only on a clear yes. Never call it for anything else. [runs now]',
      behavior: 'BLOCKING',
      parameters: {
        type: 'OBJECT',
        properties: {
          intent: { type: 'STRING', enum: ['yes', 'no', 'change', 'unclear'], description: 'yes = save it, no = cancel, change = a value is corrected, unclear = anything else' },
          reply: { type: 'STRING', description: 'The owner\'s words, exactly as heard' },
        },
        required: ['intent'],
      },
    },
    { name: 'read_screen', description: 'LAST RESORT: read the page text, only for something no data tool answers. For money, orders, dates or risk use the read_ data tools. [runs now]', behavior: 'BLOCKING' },
  ];
  return [...fromRegistry, ...client];
}

// ── Setup frame (the server locks it into the ephemeral token) ──
export interface CommandSetupOptions {
  model: string;
  voice: string;
  input: string;       // our code
  reply: string;       // our code
  systemText: string;  // from server/providers/brain-prompt.ts
  resumeHandle?: string | null;
  /** server VAD (realtimeInputConfig.automaticActivityDetection); from server/.env, see .env.example */
  vad?: LiveVadOptions | null;
  /** reads and page moves NON_BLOCKING (talk while acting) */
  asyncReads?: boolean;
  /** Gemini-only: every language she understands (input transcription); default: only the input language */
  understand?: readonly string[];
}

export interface LiveVadOptions { silenceDurationMs?: number; prefixPaddingMs?: number; startOfSpeechSensitivity?: 'START_SENSITIVITY_HIGH' | 'START_SENSITIVITY_LOW'; endOfSpeechSensitivity?: 'END_SENSITIVITY_HIGH' | 'END_SENSITIVITY_LOW' }

/** VAD from env: LIVE_VAD_SILENCE_MS, LIVE_VAD_PREFIX_MS, LIVE_VAD_START (high|low), LIVE_VAD_END (high|low). Unset → the
 *  tuned defaults: 700 ms of quiet ends a turn (the server default is about 800 ms), 300 ms prefix, LOW end sensitivity
 *  so a thinking pause ("Ravi ka… haan, 500") does not cut in, HIGH start sensitivity so barge-in is quick. */
export function liveVadFromEnv(env: Record<string, string | undefined>): LiveVadOptions {
  const num = (v: string | undefined, d: number, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
  const sens = (v: string | undefined, d: 'HIGH' | 'LOW') => (String(v || '').toUpperCase() === 'HIGH' ? 'HIGH' : String(v || '').toUpperCase() === 'LOW' ? 'LOW' : d);
  return {
    silenceDurationMs: num(env.LIVE_VAD_SILENCE_MS, 700, 200, 3000),
    prefixPaddingMs: num(env.LIVE_VAD_PREFIX_MS, 300, 20, 1000),
    startOfSpeechSensitivity: `START_SENSITIVITY_${sens(env.LIVE_VAD_START, 'HIGH')}` as LiveVadOptions['startOfSpeechSensitivity'],
    endOfSpeechSensitivity: `END_SENSITIVITY_${sens(env.LIVE_VAD_END, 'LOW')}` as LiveVadOptions['endOfSpeechSensitivity'],
  };
}

export function buildCommandLiveSetup(o: CommandSetupOptions) {
  const input = liveCmdLang(o.input) || COMMAND_LANGS[0];
  const reply = liveCmdLang(o.reply) || input;
  const model = o.model.startsWith('models/') ? o.model : `models/${o.model}`;
  return {
    model,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: o.voice } },
        languageCode: reply.live,
      },
      thinkingConfig: { includeThoughts: false },
    },
    systemInstruction: { parts: [{ text: `${o.systemText}\nThe owner speaks ${input.name}. Reply in ${reply.name} unless the owner asks for another language.` }] },
    tools: [{ functionDeclarations: commandToolDeclarations(Boolean(o.asyncReads)) }],
    inputAudioTranscription: { languageCodes: o.understand?.length ? [...new Set([input.live, ...o.understand.map((c) => liveCmdLang(c)?.live).filter(Boolean) as string[]])] : [input.live] },
    ...(o.vad ? { realtimeInputConfig: { automaticActivityDetection: { disabled: false, ...o.vad } } } : {}),
    outputAudioTranscription: {},
    sessionResumption: o.resumeHandle ? { handle: o.resumeHandle } : {},
    contextWindowCompression: { slidingWindow: {} },
  };
}

// ── Self-echo ──
const echoWords = (t: string) => t.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
/**
 * Is this "owner" transcription really Zubaan's own voice coming back through the speakers? True when, while she is
 * speaking, at least 2 words were heard and 80% or more of them are words she has just said. Browser echo
 * cancellation is on as well; this is the second check for laptop speakers.
 */
export function isSelfEcho(heardPiece: string, herRecentSpeech: string): boolean {
  const h = echoWords(heardPiece); if (h.length < 2) return false;
  const said = new Set(echoWords(herRecentSpeech)); if (!said.size) return false;
  return h.filter((w) => said.has(w)).length / h.length >= 0.8;
}

// ── Number guard ──
/**
 * Did Gemini's speech keep to the code-made lines? Any number it said that no line has is a mismatch
 * at once (cut the audio). At the end of the turn, a line's number that was never heard counts only if
 * the speech had numbers at all (Gemini may read "2,000" as words in another language's script that the
 * transcript does not turn into digits).
 */
/** "2 450" (French), "2.450" (German, Portuguese), "2 450" with a thin space → "2450". Decimals ("2.5") are kept. */
export function groupDigits(text: string): string {
  return String(text || '').replace(/(\d)[ .\u00a0\u202f'](?=\d{3}(?!\d))/g, '$1');
}

/** Digits only (any script's digits), for replies in languages whose words the Hindi/English number parser does not know. */
const DIGIT_ZEROS = [0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xff10];
/** Digits of any of these scripts (Arabic-Indic, Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, full-width) → ASCII. */
export function anyDigitsToAscii(text: string): string {
  return toAsciiDigits(String(text || '')).replace(/\p{Nd}/gu, (ch) => {
    const cp = ch.codePointAt(0)!;
    const z = DIGIT_ZEROS.find((zero) => cp >= zero && cp <= zero + 9);
    return z === undefined ? ch : String(cp - z);
  });
}

function digitNumbers(text: string): number[] {
  const out = new Set<number>();
  for (const m of groupDigits(anyDigitsToAscii(text)).match(/\d[\d,]*(?:\.\d+)?/g) || []) {
    const n = Number(m.replace(/,/g, ''));
    if (Number.isFinite(n)) out.add(n);
  }
  return [...out];
}

/**
 * digitsOnly: the reply is not Hindi/English — compare digits only ("pedido do Ravi" must not read "do" as 2).
 */
export function numberGuard(lines: string[], spoken: string, final: boolean, digitsOnly = false): { ok: boolean; extra: number[]; missing: number[] } {
  const pick = (t: string) => (digitsOnly ? digitNumbers(t) : numbersIn(groupDigits(t)));
  const want = new Set(lines.flatMap((l) => pick(l)).filter((n) => n !== 0));
  const got = pick(spoken).filter((n) => n !== 0);
  const extra = got.filter((n) => !want.has(n));
  const gotSet = new Set(got);
  const missing = final && got.length ? [...want].filter((n) => !gotSet.has(n)) : [];
  return { ok: extra.length === 0 && missing.length === 0, extra, missing };
}

/** The tool response object Gemini gets: ok, the code-made line to speak, and (short) data. */
export interface CommandToolResult {
  ok: boolean;
  say: string;
  error?: string;
  data?: Record<string, unknown>;
}

/** Code-made line after a language change (Hindi Roman or English, the app's own reply templates). */
export function langSwitchLine(uiLang: string, next: { input: string; reply: string; screen: string }): string {
  const n = (c: string) => liveCmdLang(c)?.name || c;
  if (String(uiLang).startsWith('en')) return `Okay. You speak ${n(next.input)}, I reply in ${n(next.reply)}, screen in ${n(next.screen)}.`;
  return `Theek hai. Aap ${n(next.input)} mein boliye, jawab ${n(next.reply)} mein, screen ${n(next.screen)} mein.`;
}
