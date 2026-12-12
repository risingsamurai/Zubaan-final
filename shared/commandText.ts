// shared/commandText.ts — Zubaan Command: spoken lines, labels and the feature ring (Hindi Roman + English only).
// Verdicts come from FEATURES_CHECK.md (10 Dec 2026). Only "working" features are wired as live circles;
// "partly" ones are shown greyed with a one-line reason that Zubaan says if asked.
export type CommandLang = 'hi' | 'en';
export const commandLang = (l?: string | null): CommandLang => (/^en/i.test(String(l || '')) ? 'en' : 'hi');

export interface CommandFeature {
  id: string; screen: string; icon: string; verdict: 'working' | 'partly';
  label: { hi: string; en: string }; line: { hi: string; en: string }; reason?: { hi: string; en: string };
  /** words that name the feature when said alone in Command (lower case) */
  names: string[];
}

export const COMMAND_FEATURES: CommandFeature[] = [
  { id: 'home', screen: 'home', icon: '🏠', verdict: 'working', label: { hi: 'Home', en: 'Home' }, line: { hi: 'Aaj ke order, baaki paisa aur risk.', en: "Today's orders, money due and risk." }, names: ['home', 'ghar'] },
  { id: 'ledger', screen: 'promise-ledger', icon: '📒', verdict: 'working', label: { hi: 'Promise Ledger', en: 'Promise Ledger' }, line: { hi: 'Saare order aur payment.', en: 'All orders and payments.' }, names: ['promise ledger', 'ledger', 'orders'] },
  { id: 'chainmind', screen: 'chainmind', icon: '🔗', verdict: 'working', label: { hi: 'ChainMind', en: 'ChainMind' }, line: { hi: 'Parts aur unki deri.', en: 'Parts and their delays.' }, names: ['chainmind', 'chain mind', 'parts'] },
  { id: 'futuresight', screen: 'futuresight', icon: '🔭', verdict: 'working', label: { hi: 'FutureSight', en: 'FutureSight' }, line: { hi: 'Kaunse order late ho sakte hain, anumaan.', en: 'Orders that may be late, with the reason.' }, names: ['futuresight', 'future sight', 'risk'] },
  { id: 'visual', screen: 'visual-promise', icon: '📐', verdict: 'working', label: { hi: 'Visual Promise', en: 'Visual Promise' }, line: { hi: 'Naap aur design ki baatein.', en: 'Measurements and design notes.' }, names: ['visual promise', 'naap', 'spec'] },
  { id: 'dispute', screen: 'dispute-twin', icon: '⚖️', verdict: 'working', label: { hi: 'Panch (vivaad)', en: 'Dispute Twin' }, line: { hi: 'Record aur dono ki baat aamne-saamne; Panch sirf sujhaav deta hai.', en: 'The record and both versions side by side; Panch only suggests.' }, names: ['dispute twin', 'dispute', 'vivaad', 'panch'] },
  { id: 'service', screen: 'service-dna', icon: '🔧', verdict: 'working', label: { hi: 'Service DNA', en: 'Service DNA' }, line: { hi: 'Gaadi ya saamaan ki purani service.', en: 'Past service of a vehicle or item.' }, names: ['service dna', 'service'] },
  { id: 'hisaab', screen: 'daily-hisaab', icon: '💰', verdict: 'working', label: { hi: 'Daily Hisaab', en: 'Daily Accounts' }, line: { hi: 'Aaj kitna aaya, kitna baaki.', en: 'What came in today and what is due.' }, names: ['daily hisaab', 'hisaab', 'accounts'] },
  { id: 'baatchet', screen: 'baatchet', icon: '💬', verdict: 'working', label: { hi: 'Baatcheet', en: 'Customer Chats' }, line: { hi: 'Grahak ke jawab, khoj ke saath.', en: 'Customer replies, searchable.' }, names: ['baatchet', 'baatcheet', 'slips'] },
  { id: 'anuvaad', screen: 'anuvaad', icon: '🗣️', verdict: 'working', label: { hi: 'Anuvaad', en: 'Live Translator' }, line: { hi: 'Grahak ki bhasha mein baat.', en: "Talk in the customer's language." }, names: ['anuvaad', 'translate'] },
  { id: 'shop', screen: 'shop', icon: '🛍️', verdict: 'working', label: { hi: 'Bolo Aur Becho', en: 'Sell by Voice' }, line: { hi: 'Photo aur awaaz se product, dukaan ka link.', en: 'Products from a photo and voice; a shop link.' }, names: ['bolo aur becho', 'shop', 'dukaan'] },
  { id: 'galla', screen: 'galla', icon: '🧮', verdict: 'partly', label: { hi: 'Galla Milan', en: 'Cash Count' }, line: { hi: 'Note gin kar galla milao.', en: 'Count the cash drawer by voice.' }, reason: { hi: 'Ginti ke beech doosre command nahi chalte; "galla chhodo" bolna padta hai.', en: 'While counting, other commands are refused; say "galla chhodo" to leave.' }, names: ['galla', 'galla milan', 'cash'] },
  { id: 'deal', screen: 'baat-pakki', icon: '🤝', verdict: 'working', label: { hi: 'Baat Pakki', en: 'Deal Confirm' }, line: { hi: 'Mol-bhav sunkar order banata hai.', en: 'Listens to a haggle and drafts the order.' }, names: ['baat pakki', 'sauda'] },
  { id: 'saakh', screen: 'saakh', icon: '📊', verdict: 'working', label: { hi: 'Saakh', en: 'Shop Credit Report' }, line: { hi: 'Aay aur udhaar ki report.', en: 'Income and credit report.' }, names: ['saakh', 'report'] },
  { id: 'settings', screen: 'settings', icon: '⚙️', verdict: 'working', label: { hi: 'Settings', en: 'Settings' }, line: { hi: 'Dimaag, awaaz aur Panch ke niyam.', en: 'Brain mode, voice and Panch rules.' }, names: ['settings', 'setting'] },
  { id: 'customer-link', screen: 'promise-ledger', icon: '📱', verdict: 'working', label: { hi: 'Grahak link', en: 'Customer link' }, line: { hi: 'Grahak haan ya nahi bolta hai.', en: 'The customer says yes or no.' }, names: ['customer link', 'grahak link'] },
];

/**
 * The inner ring around the robot (desktop: three orbs on each side; phone: they join the outer ring).
 * Left: make and agree. Right: anyone can run the shop. Same shape as the outer ring so voice and taps work alike.
 */
export const COMMAND_ORBS: Array<CommandFeature & { side: 'left' | 'right' }> = [
  { id: 'smart-cut', side: 'left', screen: 'smart-cut', icon: '✂️', verdict: 'working', label: { hi: 'Smart Cut', en: 'Smart Cut' }, line: { hi: 'Naap se poore size ka pattern aur kitna kapda lena hai.', en: 'Measurements to a full-size pattern and how much cloth to buy.' }, names: ['smart cut', 'smartcut', 'pattern'] },
  { id: 'design-lock', side: 'left', screen: 'design-lock', icon: '🔏', verdict: 'working', label: { hi: 'Design Lock', en: 'Design Lock' }, line: { hi: 'Grahak ka design sketch banta hai; grahak phone par pakka karta hai.', en: 'The customer\'s design as a sketch they approve on their phone.' }, names: ['design lock', 'design pakka', 'sketch'] },
  { id: 'picture-bill', side: 'left', screen: 'picture-bill', icon: '🖼️', verdict: 'working', label: { hi: 'Picture Bill', en: 'Picture Bill' }, line: { hi: 'Tasveeron wala bill jo khud bolkar sunata hai.', en: 'A bill in pictures that reads itself aloud.' }, names: ['picture bill', 'tasveer bill', 'photo bill'] },
  { id: 'blindfold', side: 'right', screen: 'blindfold', icon: '🕶️', verdict: 'working', label: { hi: 'Blindfold Mode', en: 'Blindfold Mode' }, line: { hi: 'Sab bolkar; camera note pehchanta hai; wapas kitna, code batata hai.', en: 'Everything read aloud; the camera names the note; code works out the change.' }, names: ['blindfold', 'blindfold mode', 'blind mode'] },
  { id: 'deaf-mode', side: 'right', screen: 'deaf-mode', icon: '💬', verdict: 'working', label: { hi: 'Deaf Mode', en: 'Deaf Mode' }, line: { hi: 'Grahak ki baat bade akshar mein; aap likhiye, phone bolega.', en: 'Big captions of the customer; you type, the phone speaks.' }, names: ['deaf mode', 'deaf', 'captions'] },
  { id: 'sign-speak', side: 'left', screen: 'sign-speak', icon: '🤟', verdict: 'working', label: { hi: 'Sign Speak', en: 'Sign Speak' }, line: { hi: 'Haath se number aur haan-na dikhaiye; phone grahak ki bhasha mein bolta hai.', en: 'Show numbers, yes and no by hand; the phone says them in the customer\'s language.' }, names: ['sign speak', 'signspeak', 'sign language', 'hand signs'] },
  { id: 'head-control', side: 'right', screen: 'access', icon: '🙂', verdict: 'working', label: { hi: 'Head Control', en: 'Head Control' }, line: { hi: 'Sir se pointer, aankh band karke tap, muskaan se haan.', en: 'Head moves the pointer, a blink taps, a smile says yes.' }, names: ['head control', 'headcontrol', 'access', 'accessibility'] },
  { id: 'no-text', side: 'right', screen: 'access', icon: '🔲', verdict: 'working', label: { hi: 'No-Text Mode', en: 'No-Text Mode' }, line: { hi: 'Poori dukaan tasveer aur awaaz mein.', en: 'The whole shop in pictures and voice.' }, names: ['no text', 'no-text', 'no text mode', 'picture mode'] },
];

const T = {
  hi: {
    title: 'Zubaan Command', exit: 'Wapas', listening: 'Sun rahi hoon', thinking: 'Samajh rahi hoon', speaking: 'Bol rahi hoon',
    waiting: 'Aapki haan ka intezaar', done: 'Ho gaya', error: 'Gadbad hui', idle: 'Boliye, main sun rahi hoon',
    heard: 'सुना', understood: 'समझा', confirm: 'पुष्टि', finished: 'हो गया',
    welcome: 'Zubaan Command khula. Jo karna hai, seedha boliye.', bye: 'Command band. Wahin wapas.',
    askAgain_unclear: 'Saaf nahi suna. Haan ya nahi?', askAgain_low_confidence: 'Pakka? Haan ya nahi boliye.', askAgain_too_late: 'Thoda samay ho gaya. Ek baar phir haan ya nahi?',
    unclearNoContext: 'Kis grahak ya kaam ki baat hai?', unclearWithOrder: '{name} ke order mein kya karna hai?',
    stopped: '', greyed: '{label}: {reason}', featureOpen: '{label} khol rahi hoon.',
    capabilitiesIntro: 'Main yeh kar sakti hoon.', summary: '{n} kaam hue.', summaryWait: '{n} kaam hue. Ab aapki haan chahiye.',
    panelEmpty: 'Boliye: jo screen chahiye, woh yahan khulegi.', transcriptBtn: 'Poori baatcheet',
    nodeDetail: '{label}: {ms} ms', noNode: 'Abhi koi kadam nahi hai.', transcript: 'Aapne kaha', reply: 'Zubaan', suggestions: 'Aage kya',
    reconnecting: 'Dobara jod rahi hoon… (koshish {n})', geminiDown: 'Gemini juda nahi hai. Internet check kijiye.', readOnScreen: 'Kripya screen par padhiye.',
    notConnected: 'Gemini juda nahi hai: yeh line screen par hai.', notReady: '{label} abhi taiyaar nahi hai. {reason}', changeAsk: 'Kaun sa number badalna hai? Jaise "500 nahi 600".',
    sessionEnd: 'Theek hai, band kar rahi hoon.',
    brainTitle: 'Live Brain', brainYou: 'Aap', brainModel: 'Gemini Live', brainPlanner: 'Planner', brainRules: 'Niyam', brainCheck: 'Plan jaanch', brainTool: 'Tool', brainDb: 'Database', brainScreen: 'Screen', brainFirstAudio: 'Pehli awaaz',
    chipHeard: 'Suna', chipUnderstood: 'Samjha', chipChecked: 'Jaancha', chipRan: 'Tool chala', chipSaved: 'Save hua', chipDone: 'Ho gaya', chipWait: 'Haan chahiye',
    brainPause: 'Rok', brainResume: 'Chalao', brainReplay: 'Dobara dikhao', brainReplaying: 'Pichhla command, asli samay ke saath', brainNoRun: 'Abhi tak koi command nahi chala.',
    brainCollapse: 'Chhota karo', brainExpand: 'Bada karo', brainInsight: 'Khaas baat', brainNow: 'Abhi',
    insightIdle: 'Order, paise ya tareekh ke baare mein poochhiye; sahi page khul jaata hai.', insightWait: 'Aapki haan ke bina kuch save nahi hota.',
    insightSaved: 'Aapki haan ke baad save hua, samay ke saath.', insightRead: 'Rakam aur tareekh aapke record se aati hai.',
    insightNav: 'Aapka maanga page khula.', insightFail: 'Yeh kadam nahi chala; kuch save nahi hua.',
    viewBrain: 'Brain', viewResult: 'Nateeja', brainReplaySay: 'Dekhiye, pichhla command kaise chala.',
  },
  en: {
    title: 'Zubaan Command', exit: 'Back', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking',
    waiting: 'Waiting for your yes', done: 'Done', error: 'Something failed', idle: 'Speak, I am listening',
    heard: 'Heard you', understood: 'Understood', confirm: 'Say yes to save', finished: 'Done',
    welcome: 'Zubaan Command is open. Just say what you need.', bye: 'Command closed. Back where you were.',
    askAgain_unclear: 'I did not catch that. Yes or no?', askAgain_low_confidence: 'Are you sure? Say yes or no.', askAgain_too_late: 'Some time has passed. Yes or no, once more?',
    unclearNoContext: 'Which customer or task do you mean?', unclearWithOrder: "What should I do with {name}'s order?",
    stopped: '', greyed: '{label}: {reason}', featureOpen: 'Opening {label}.',
    capabilitiesIntro: 'Here is what I can do.', summary: '{n} steps done.', summaryWait: '{n} steps done. Now I need your yes.',
    panelEmpty: 'Speak: the screen you ask for opens here.', transcriptBtn: 'Transcript',
    nodeDetail: '{label}: {ms} ms', noNode: 'No step yet.', transcript: 'You said', reply: 'Zubaan', suggestions: 'Next',
    reconnecting: 'Reconnecting… (try {n})', geminiDown: 'Gemini not connected. Check the internet.', readOnScreen: 'Please read it on screen.',
    notConnected: 'Gemini is not connected: the line is on screen.', notReady: '{label} is not ready yet. {reason}', changeAsk: 'Which number should change? Say it like "not 500, 600".',
    sessionEnd: 'Okay, closing.',
    brainTitle: 'Live Brain', brainYou: 'You', brainModel: 'Gemini Live', brainPlanner: 'Planner', brainRules: 'Rules', brainCheck: 'Plan check', brainTool: 'Tool', brainDb: 'Database', brainScreen: 'Screen', brainFirstAudio: 'First audio',
    chipHeard: 'Heard', chipUnderstood: 'Understood', chipChecked: 'Checked', chipRan: 'Ran tool', chipSaved: 'Saved', chipDone: 'Done', chipWait: 'Needs yes',
    brainPause: 'Pause', brainResume: 'Resume', brainReplay: 'Replay', brainReplaying: 'Last command, real timings', brainNoRun: 'No command has run yet.',
    brainCollapse: 'Collapse', brainExpand: 'Expand', brainInsight: 'Key insight', brainNow: 'Now',
    insightIdle: 'Ask about an order, money or a date; the right page opens.', insightWait: 'Nothing is saved until you say yes.',
    insightSaved: 'Saved after your yes, with the time.', insightRead: 'Amounts and dates come from your records.',
    insightNav: 'Opened the page you asked for.', insightFail: 'That step did not run; nothing was saved.',
    viewBrain: 'Brain', viewResult: 'Result', brainReplaySay: 'Here is how the last command ran.',
  },
} as const;
export type CommandKey = keyof typeof T.hi;

/** The English table: the source for machine-translated screen text in unreviewed languages. */
export function commandTextTable(lang: 'hi' | 'en' = 'en'): Record<string, string> {
  return { ...T[lang] } as Record<string, string>;
}

export function commandText(lang: string | null | undefined, key: CommandKey, vars: Record<string, string | number> = {}): string {
  const s: string = T[commandLang(lang)][key];
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/** Short spoken label for a plan step (3 words or fewer), by tool name. */
export function stepLabel(tool: string, lang?: string | null): { icon: string; label: string } {
  const L = commandLang(lang);
  const M: Record<string, [string, string, string]> = {
    order_open: ['📂', 'ऑर्डर खोला', 'Order opened'], read_order_lookup: ['🔎', 'ऑर्डर देखा', 'Order looked up'], read_order_history: ['🕘', 'इतिहास देखा', 'History checked'],
    order_create: ['📝', 'नया ऑर्डर', 'New order'], order_record_payment: ['💵', 'पेमेंट लिखना', 'Record payment'], payment_record: ['💵', 'पेमेंट लिखना', 'Record payment'],
    order_change_date: ['📅', 'तारीख बदलना', 'Change date'], dependency_add: ['🔗', 'पार्ट जोड़ना', 'Add part'], dependency_report_delay: ['⏳', 'देरी लिखना', 'Mark delay'],
    spec_create: ['📐', 'नाप लिखना', 'Save spec'], service_add_record: ['🔧', 'सर्विस लिखना', 'Save service'], send_to_customer: ['📨', 'WhatsApp संदेश', 'WhatsApp message'], customer_save_phone: ['📇', 'नंबर सेव करना', 'Save number'],
    dispute_propose: ['⚖️', 'विवाद देखा', 'Dispute opened'], dispute_open: ['⚖️', 'विवाद दिखाया', 'Dispute shown'], dispute_close: ['⚖️', 'केस बंद करना', 'Close the case'], panch_start: ['🧑‍⚖️', 'पंच बुलाया', 'Panch called'], interpreter_start: ['•', 'इंटरप्रेटर शुरू', 'Interpreter started'], voice_note_check: ['•', 'वॉइस नोट', 'Voice note'], voice_note_answer: ['•', 'नोट ठीक किया', 'Note updated'], voice_note_propose: ['•', 'ड्राफ़्ट ऑर्डर', 'Draft order'], bill_check: ['•', 'बिल चेक', 'Bill Check opened'], bill_save: ['•', 'बिल सेव करना', 'Save the bill'], bill_message_supplier: ['•', 'सप्लायर को मैसेज', 'Message to supplier'], bill_mark_risk: ['•', 'ऑर्डर जोखिम में', 'Order at risk'], get_updates: ['•', 'आज का अपडेट', 'Updates'], smart_cut: ['•', 'स्मार्ट कट', 'Smart Cut'], design_lock: ['•', 'डिज़ाइन स्केच', 'Design sketch'], design_lock_send: ['•', 'डिज़ाइन भेजना', 'Send the design'], picture_bill: ['•', 'पिक्चर बिल', 'Picture Bill'], access_mode: ['•', 'एक्सेस मोड', 'Access mode'], note_check: ['•', 'नोट पहचान', 'Note check'], change_calc: ['•', 'वापस कितना', 'Change worked out'], show_qr: ['•', 'QR कोड', 'QR code'], records_open: ['•', 'रिकॉर्ड्स खोले', 'Records opened'], records_ask: ['•', 'रिकॉर्ड्स से जवाब', 'Answer from Records'], records_export: ['•', 'डाउनलोड', 'Export'], worker_add: ['•', 'नया कारीगर', 'New worker'], worker_rate_set: ['•', 'पीस रेट', 'Piece rate'], worker_log_work: ['•', 'आज का काम', 'Work logged'], worker_advance: ['•', 'एडवांस', 'Advance'], worker_owed: ['•', 'कितना देना है', 'Amount owed'], worker_settle: ['•', 'हफ़्ते का हिसाब', 'Settle the week'], worker_correct: ['•', 'गिनती सुधार', 'Count corrected'], worker_send_link: ['•', 'कारीगर को लिंक', 'Link for worker'], read_daily_hisaab: ['💰', 'हिसाब दिखाया', 'Accounts shown'], read_balance_summary: ['💰', 'बाकी देखा', 'Balance checked'],
    show_visual: ['📊', 'चार्ट दिखाया', 'Chart shown'], read_risk_list: ['🔭', 'जोखिम देखा', 'Risk checked'], read_blocked_orders: ['🔗', 'रुके ऑर्डर', 'Blocked orders'], read_due_this_week: ['📅', 'इस हफ़्ते', 'Due this week'],
    nav_open: ['🧭', 'स्क्रीन खोली', 'Screen opened'], nav_screen: ['🧭', 'स्क्रीन खोली', 'Screen opened'], nav_back: ['↩️', 'पीछे गए', 'Went back'], nav_home: ['🏠', 'होम खोला', 'Home opened'],
    nav_row: ['📂', 'पंक्ति खोली', 'Row opened'], ui_verify_record: ['🛡️', 'रिकॉर्ड जाँचा', 'Record checked'], read_latest_customer_clip: ['🎧', 'क्लिप सुनी', 'Clip found'],
    search_slips: ['💬', 'पर्ची खोजी', 'Slips searched'], list_slips: ['💬', 'पर्चियाँ दिखाईं', 'Slips shown'], read_business_query: ['📊', 'जवाब दिया', 'Answered'],
    memory_list: ['•', 'याद देखी', 'Memory read'], ui_copy_link: ['•', 'लिंक कॉपी', 'Copy link'], memory_remember: ['•', 'याद रखना', 'Remember'], memory_forget: ['•', 'भूलना', 'Forget'],
    open_slip: ['💬', 'पर्ची खोली', 'Slip opened'], get_slip_summary: ['💬', 'पर्ची पढ़ी', 'Slip read'], latest_customer_reply: ['🎧', 'ग्राहक का जवाब', 'Customer reply'], slip_play_clip: ['🎧', 'रिकॉर्डिंग चलाई', 'Recording played'],
    ui_search: ['🔎', 'खोजा', 'Searched'], ui_scroll: ['↕️', 'स्क्रॉल किया', 'Scrolled'], ui_play_voice: ['🎧', 'आवाज़ चलाई', 'Played voice'], ui_press: ['👆', 'बटन दबाया', 'Button pressed'],
    search_by_meaning: ['🔎', 'खोजा', 'Searched'], resolve_reference: ['👤', 'नाम पहचाना', 'Name matched'], open_command_center: ['🧭', 'कमांड खोला', 'Command opened'],
    exit_command_center: ['↩️', 'कमांड बंद', 'Command closed'], set_language: ['🌐', 'भाषा बदली', 'Language changed'], stop: ['⏹️', 'रुकी', 'Stopped'], end_session: ['⏹️', 'बात खत्म', 'Session ended'],
    report_owner_reply: ['💬', 'जवाब समझा', 'Reply noted'], read_screen: ['👀', 'स्क्रीन पढ़ी', 'Screen read'],
  };
  const m = M[tool];
  // an unknown tool never shows its internal name: a plain "step done" in the app language
  return m ? { icon: m[0], label: L === 'en' ? m[2] : m[1] } : { icon: '•', label: L === 'en' ? 'Step done' : 'काम हुआ' };
}

/** Three next actions from fixed rules (never a model guess). */
export function commandSuggestions(last: { tools?: string[]; kind?: string } | null, lang?: string | null): string[] {
  const en = commandLang(lang) === 'en';
  const tools = last?.tools || [];
  const has = (...t: string[]) => t.some((x) => tools.includes(x) || last?.kind === x);
  if (has('dependency_report_delay', 'order_change_date', 'dep.delay', 'order.date')) return en ? ['Tell the customer', 'Show FutureSight', 'Open ChainMind'] : ['Grahak ko batayein?', 'FutureSight dikhao', 'ChainMind kholo'];
  if (has('order_create', 'order.new')) return en ? ['Send the customer link', "Today's accounts", 'Open Promise Ledger'] : ['Grahak ko link bhejo', 'Aaj ka hisaab dikhao', 'Promise Ledger kholo'];
  if (has('order_record_payment', 'payment_record', 'order.payment')) return en ? ["Today's accounts", 'Who still owes?', 'Open Saakh'] : ['Aaj ka hisaab dikhao', 'Kiska baaki hai?', 'Saakh dikhao'];
  if (has('read_daily_hisaab', 'read_balance_summary')) return en ? ['Which orders are at risk?', 'Count the cash', 'Open Promise Ledger'] : ['Kaunse order risk mein hain?', 'Galla gino', 'Promise Ledger kholo'];
  return en ? ["Show today's accounts", 'Which orders are at risk?', 'Listen to a deal'] : ['Aaj ka hisaab dikhao', 'Kaunse order risk mein hain?', 'Sauda suno'];
}

export const COMMAND_OPEN = /^(zubaan command|command kholo|command mode|command khol do|open command|ज़ुबान कमांड|कमांड खोलो)$/i;
export const COMMAND_EXIT = /^(bahar jao|bahar|exit|close command|command band karo|command band|wapas jao|बाहर जाओ)$/i;
export const COMMAND_STOP = /^(ruko|ruk jao|stop|chup|bas karo|रुको)$/i;
export const COMMAND_CAPABILITIES = /^(kya kya kar sakte ho|kya kya kar sakti ho|tum kya kar sakti ho|what can you do|help me|kya kar sakte ho|क्या क्या कर सकते हो)$/i;
export const COMMAND_WHAT_IS = /^(yeh kya hai|ye kya hai|what is this|यह क्या है)$/i;
export const COMMAND_HOW_WORK = /^(show me how you work|how do you work|kaise kaam karti ho|kaise kaam karte ho|dikhao kaise kaam karti ho|कैसे काम करती हो)$/i;

/**
 * A step label a person would say: "Opening Promise Ledger" while it runs, "Promise Ledger opened" when done.
 * Falls back to stepLabel() for tools without a screen.
 */
export function humanStepLabel(tool: string, args: Record<string, unknown> | null | undefined, done: boolean, lang?: string | null): { icon: string; label: string } {
  const L = commandLang(lang);
  const target = String((args as any)?.target ?? (args as any)?.screen ?? '').toLowerCase();
  if ((tool === 'nav_open' || tool === 'nav_screen') && target) {
    const f = COMMAND_FEATURES.find((x) => x.screen === target || x.id === target || x.names.includes(target));
    const name = f ? f.label[L] : target.replace(/-/g, ' ');
    return { icon: f?.icon || '🧭', label: L === 'en' ? (done ? `${name} opened` : `Opening ${name}`) : (done ? `${name} खोला` : `${name} खोल रही हूँ`) };
  }
  if (tool === 'nav_home') return { icon: '🏠', label: L === 'en' ? (done ? 'Home opened' : 'Opening Home') : (done ? 'होम खोला' : 'होम खोल रही हूँ') };
  return stepLabel(tool, lang);
}
