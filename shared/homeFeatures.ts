// The "All features" grid on Home: one card per row of FEATURES_CHECK.md (numbered rows and the unnumbered ones).
// status comes from the check's verdict: "Working…" → working; Partly / not checked / not wired / not built → progress.
// Cards that are not ready are greyed, never hidden. Each card's Open button is a voice action (home-feature-<id>).
// Pure data: no browser or server imports.

export interface HomeFeature {
  id: string;
  /** row number in FEATURES_CHECK.md, or 0 for the unnumbered rows */
  row: number;
  icon: string;
  name: string;
  line: { en: string; hi: string };
  status: 'working' | 'progress';
  /** the screen the Open button goes to; none → the card has no Open target */
  screen?: string;
  /** what to say (shown on the card) */
  say: string;
  /** a number from /api/stats to show on the card */
  stat?: 'open' | 'risk' | 'collect' | 'week';
}

export const HOME_FEATURES: HomeFeature[] = [
  { id: 'home-stats', row: 1, icon: '🏠', name: 'Home stats', line: { en: 'Open orders, money to collect, orders at risk.', hi: 'Khule order, baaki paisa, risk wale order.' }, status: 'working', screen: 'home', say: 'home kholo', stat: 'open' },
  { id: 'voice-order', row: 2, icon: '🎙️', name: 'Voice order + "haan"', line: { en: 'Speak an order; it is read back and saved only after "haan".', hi: 'Order boliye; padh kar sunaya jaata hai, "haan" ke baad hi save.' }, status: 'working', screen: 'promise-ledger', say: 'Sharma ji 2000 ka, 500 advance' },
  { id: 'ledger', row: 3, icon: '📒', name: 'Promise Ledger', line: { en: 'All orders and payments by voice.', hi: 'Saare order aur payment, awaaz se.' }, status: 'working', screen: 'promise-ledger', say: 'Promise Ledger kholo', stat: 'collect' },
  { id: 'order-detail', row: 4, icon: '📂', name: 'Order detail + chain check', line: { en: "One order's events, linked rows and the chain check.", hi: 'Ek order ke events aur chain jaanch.' }, status: 'working', screen: 'promise-ledger', say: 'Sharma ji ka order kholo' },
  { id: 'chainmind', row: 5, icon: '🔗', name: 'ChainMind', line: { en: 'Parts per order and their delays.', hi: 'Har order ke parts aur unki deri.' }, status: 'working', screen: 'chainmind', say: 'ChainMind kholo' },
  { id: 'futuresight', row: 6, icon: '🔭', name: 'FutureSight', line: { en: 'Orders that may be late, with the reason (anumaan).', hi: 'Kaunse order late ho sakte hain, wajah ke saath (anumaan).' }, status: 'working', screen: 'futuresight', say: 'kaunse order risk mein hain', stat: 'risk' },
  { id: 'visual', row: 7, icon: '📐', name: 'Visual Promise', line: { en: 'Measurements and design notes for an order.', hi: 'Order ke naap aur design.' }, status: 'working', screen: 'visual-promise', say: 'Visual Promise kholo' },
  { id: 'dispute', row: 8, icon: '⚖️', name: 'Dispute Twin', line: { en: "Owner's and customer's versions side by side.", hi: 'Dukaan aur grahak ki baat, aamne-saamne.' }, status: 'working', screen: 'dispute-twin', say: 'DisputeTwin kholo' },
  { id: 'service-dna', row: 9, icon: '🔧', name: 'Service DNA', line: { en: 'Service history per vehicle or item.', hi: 'Har gaadi ya cheez ki service history.' }, status: 'working', screen: 'service-dna', say: 'Service DNA kholo' },
  { id: 'daily-hisaab', row: 10, icon: '💰', name: 'Daily Hisaab', line: { en: 'Collected, due and today, plus the cash row.', hi: 'Aaj aaya, baaki, aur galla.' }, status: 'working', screen: 'daily-hisaab', say: 'aaj ka hisaab', stat: 'week' },
  { id: 'baatcheet', row: 11, icon: '💬', name: 'Baatcheet slips', line: { en: 'One searchable slip of customer replies per order.', hi: 'Har order ki grahak baatcheet, khoj ke saath.' }, status: 'working', screen: 'baatchet', say: 'baatcheet kholo' },
  { id: 'anuvaad', row: 12, icon: '🗣️', name: 'Anuvaad', line: { en: 'Turn-by-turn translation; money and dates checked by code (mock only).', hi: 'Baari-baari anuvaad; paisa aur tareekh code jaanchta hai (sirf mock).' }, status: 'working', screen: 'anuvaad', say: 'anuvaad shuru karo' },
  { id: 'shop-window', row: 13, icon: '🛍️', name: 'Bolo Aur Becho', line: { en: 'Products from a photo and your voice; a shop link (mock only).', hi: 'Photo aur awaaz se product; dukaan ka link (sirf mock).' }, status: 'working', screen: 'shop', say: 'naya product' },
  { id: 'galla', row: 14, icon: '🧮', name: 'Galla Milan', line: { en: 'Count cash by voice. While counting, other commands are refused.', hi: 'Awaaz se galla gino. Ginti ke beech dusre command nahi chalte.' }, status: 'progress', screen: 'galla', say: 'galla gino' },
  { id: 'baat-pakki', row: 15, icon: '🤝', name: 'Baat Pakki', line: { en: 'Listens to a haggle; code works out the terms (mock only).', hi: 'Mol-bhaav sunta hai; sharten code nikalta hai (sirf mock).' }, status: 'working', screen: 'baat-pakki', say: 'sauda suno' },
  { id: 'panch', row: 16, icon: '🧑‍⚖️', name: 'Panch', line: { en: 'Both sides speak; up to 3 options; both must say "haan".', hi: 'Dono paksh bolte hain; 3 tak raaste; dono ki "haan" zaroori.' }, status: 'working', say: 'Imran ke liye panch bulao' },
  { id: 'saakh', row: 17, icon: '📊', name: 'Saakh', line: { en: 'Income report from confirmed records; share or print.', hi: 'Pakke records se aamdani report; share ya print.' }, status: 'working', screen: 'saakh', say: 'Saakh dikhao' },
  { id: 'phone', row: 18, icon: '📞', name: 'Phone Karega + Contacts', line: { en: 'Calls a supplier and records the answer (mock only).', hi: 'Supplier ko phone karke jawab likhta hai (sirf mock).' }, status: 'working', screen: 'settings', say: 'supplier ko phone karke pucho' },
  { id: 'settings', row: 19, icon: '⚙️', name: 'Settings', line: { en: 'Brain mode, voice and Panch policy.', hi: 'Dimaag ka mode, awaaz, Panch niyam.' }, status: 'working', screen: 'settings', say: 'settings kholo' },
  { id: 'voice-test', row: 20, icon: '🧪', name: 'Voice Test', line: { en: 'Mic and voice diagnostics.', hi: 'Mic aur awaaz ki jaanch.' }, status: 'working', screen: 'voice-test', say: 'voice test' },
  { id: 'checklist', row: 21, icon: '✅', name: 'Checklist', line: { en: 'Feature test checklist.', hi: 'Features ki test list.' }, status: 'working', screen: 'checklist', say: 'checklist kholo' },
  { id: 'ask', row: 22, icon: '❓', name: 'Ask your shop', line: { en: 'Balance and earnings questions answered from your records.', hi: 'Baaki aur kamaai ke sawaal, records se jawab.' }, status: 'working', say: 'aaj kitna kamaya' },
  { id: 'customer-link', row: 23, icon: '🔗', name: 'Customer link', line: { en: 'The customer hears the order and replies yes or no with a clip.', hi: 'Grahak order sunta hai, clip ke saath haan ya nahi.' }, status: 'progress', screen: 'promise-ledger', say: 'grahak ko link bhejo' },
  { id: 'shop-pages', row: 24, icon: '🏪', name: 'Shop pages', line: { en: 'Customers browse and send an order request (mock only).', hi: 'Grahak dekh kar order request bhejte hain (sirf mock).' }, status: 'working', screen: 'shop', say: 'saari products dikhao' },
  { id: 'saakh-share', row: 25, icon: '📤', name: 'Saakh share link', line: { en: 'Read-only share of the report; can be closed.', hi: 'Report ka sirf-padhne wala link; band ho sakta hai.' }, status: 'working', screen: 'saakh', say: 'share karo' },
  { id: 'voice-core', row: 26, icon: '🎛️', name: 'Voice core', line: { en: 'Mic session, Ctrl+Space and double Caps Lock, live draft.', hi: 'Mic session, Ctrl+Space, live draft.' }, status: 'progress', screen: 'voice-test', say: 'Ctrl+Space' },
  { id: 'brain-modes', row: 27, icon: '🧠', name: 'Brain modes', line: { en: 'AI, Auto or Classic: the AI plans, code runs it.', hi: 'AI, Auto ya Classic: AI yojana banata hai, code chalata hai.' }, status: 'progress', screen: 'settings', say: 'classic mode karo' },
  { id: 'hash-chain', row: 28, icon: '⛓️', name: 'Hash chain', line: { en: 'Each confirmed change is chained; the check recomputes it.', hi: 'Har pakka badlaav chain mein; jaanch dobara ginti karti hai.' }, status: 'working', screen: 'promise-ledger', say: 'verify karo' },
  { id: 'live-updates', row: 29, icon: '📡', name: 'Live updates', line: { en: 'The screen updates when a customer replies, no reload.', hi: 'Grahak jawab de to screen khud badalti hai.' }, status: 'working', screen: 'promise-ledger', say: 'Promise Ledger kholo' },
  { id: 'language', row: 30, icon: '🌐', name: 'Language switch', line: { en: 'Hindi, English, Kannada, Marathi by voice.', hi: 'Hindi, English, Kannada, Marathi, awaaz se.' }, status: 'working', say: 'English mein bolo' },
  { id: 'help-cards', row: 31, icon: '💡', name: 'Help cards', line: { en: '"help" explains the screen you are on.', hi: '"madad" bolo, screen samjhayi jaati hai.' }, status: 'working', say: 'madad' },
  { id: 'voice-coverage', row: 32, icon: '🎯', name: 'Voice coverage', line: { en: 'Every control has a voice id.', hi: 'Har button awaaz se chalta hai.' }, status: 'working', screen: 'checklist', say: 'checklist kholo' },
  { id: 'voice-trace', row: 33, icon: '🔍', name: 'Voice trace', line: { en: 'What was heard, by which provider, how fast.', hi: 'Kya suna, kisne, kitni der mein.' }, status: 'working', say: 'Ctrl+Shift+D' },
  { id: 'demo-data', row: 34, icon: '🧰', name: 'Demo data', line: { en: 'Separate demo databases, marked with a badge.', hi: 'Alag demo data, badge ke saath.' }, status: 'working', say: 'npm run seed:demo-ravi' },
  { id: 'gemini-tts', row: 35, icon: '🔊', name: 'Gemini voice (TTS)', line: { en: 'Gemini voice when chosen in Settings; not checked with a key.', hi: 'Settings mein chuno to Gemini awaaz; key se jaancha nahi.' }, status: 'progress', screen: 'settings', say: 'settings kholo' },
  { id: 'ek-sauda', row: 0, icon: 'exchange', name: 'Counter Dubhashiya', line: { en: 'Counter interpreter: both sides speak their own language; numbers checked by code; both confirm the deal.', hi: 'Counter par dubhashiya: dono apni bhasha mein; number code jaanchta hai; sauda dono pakka karte hain.' }, status: 'working', screen: 'ek-sauda', say: 'interpreter shuru karo' },
  { id: 'awaaz-order', row: 0, icon: 'mic', name: 'Voice Note Order', line: { en: 'Customer voice notes become draft orders: transcript, fields and dates by code; the audio is not kept; your yes saves.', hi: 'Grahak ke voice note se draft order: likhi baat, details aur tareekh code se; audio nahi rakha jaata; aapki haan se save.' }, status: 'working', screen: 'awaaz-order', say: 'voice note check karo' },
  { id: 'bill-check', row: 0, icon: 'file', name: 'Bill Jaanch', line: { en: 'Show a supplier bill to the camera: code checks the maths, quantities, past rates, delivery dates and repeated bills; your yes saves it.', hi: 'Supplier ka bill camera ko dikhaiye: hisaab, ginti, pichhla rate, delivery tareekh aur dobara aaya bill code check karta hai; aapki haan se save.' }, status: 'working', screen: 'bill-check', say: 'bill jaanch karo' },
  { id: 'worker-wages', row: 0, icon: 'user', name: 'Karigar Mazdoori', line: { en: 'Log piece-work by voice; code computes each wage, advance and balance; each worker confirms the week from a link.', hi: 'Karigar ka kaam boliye; mazdoori, advance aur baaki code nikaalta hai; har karigar link se hafta pakka karta hai.' }, status: 'working', screen: 'worker-wages', say: 'Ramesh ko kitna dena hai' },
  { id: 'records', row: 0, icon: 'database', name: 'Records', line: { en: 'The whole shop A to Z: every order, payment, customer, supplier bill, worker wage and activity, counted by code; read-only, with CSV and Word export.', hi: 'Dukaan ka poora hisaab: har order, payment, grahak, supplier bill, karigar mazdoori aur gatividhi, code se gina; sirf dekhne ke liye, CSV aur Word export.' }, status: 'working', screen: 'records', say: 'database kholo' },
  { id: 'updates', row: 0, icon: 'clock', name: 'Aaj ka update', line: { en: 'Only when you ask: up to 5 things that need you (overdue money, orders due, risks, confirmations, notes and bills), counted by code; or "Everything is okay".', hi: 'Sirf poochhne par: 5 tak cheezein jo aapka intezaar kar rahi hain, code se gini; ya "Sab theek hai".' }, status: 'working', screen: 'updates', say: 'kya update hai' },
  { id: 'qr-share', row: 0, icon: 'link2', name: 'Scan karke confirm karein', line: { en: 'npm run share gives the customer link a public address; the customer scans the QR and says yes on their own phone; your card turns green.', hi: 'npm run share se grahak link ka public address banta hai; grahak QR scan karke apne phone par haan bolta hai; aapka card hara ho jaata hai.' }, status: 'working', screen: 'qr', say: 'QR dikhao' },
  { id: 'smart-cut', row: 0, icon: 'smart-cut', name: 'Smart Cut', line: { en: 'Say the measurements: code draws a full-size paper pattern on A4 sheets (with a 5 cm test square), lays the pieces on the cloth and tells you how much cloth to buy.', hi: 'Naap boliye: code poore size ka kaagaz pattern A4 sheet par banata hai (5 cm test square ke saath), tukde kapde par bichhata hai aur batata hai kitna kapda lena hai.' }, status: 'working', screen: 'smart-cut', say: 'smart cut blouse bust 36' },
  { id: 'design-lock', row: 0, icon: 'design-lock', name: 'Design Lock', line: { en: 'The customer\'s design becomes a front and back sketch; the customer approves it on their own phone and the design is sealed with a fingerprint.', hi: 'Grahak ka design aage aur peeche ka sketch banta hai; grahak apne phone par haan karta hai aur design fingerprint se seal ho jaata hai.' }, status: 'working', screen: 'design-lock', say: 'design lock boat neck puff sleeves' },
  { id: 'picture-bill', row: 0, icon: 'picture-bill', name: 'Picture Bill', line: { en: 'A bill in pictures (notes, items, days left) that reads itself aloud in the customer\'s language; also on the customer\'s link.', hi: 'Tasveeron wala bill (note, cheezein, bache din) jo grahak ki bhasha mein khud bolkar sunata hai; grahak ke link par bhi.' }, status: 'working', screen: 'picture-bill', say: 'picture bill dikhao' },
  { id: 'blindfold', row: 0, icon: 'blindfold', name: 'Blindfold Mode', line: { en: 'Every screen is read aloud; the camera tells you which note you are holding; code works out the change.', hi: 'Har screen bolkar sunai deti hai; camera batata hai kaunsa note hai; wapas kitna dena hai, code batata hai.' }, status: 'working', screen: 'blindfold', say: 'blindfold mode chalu karo' },
  { id: 'deaf-mode', row: 0, icon: 'deaf-mode', name: 'Deaf Mode', line: { en: 'What the customer says shows as big captions; what you type is said aloud in the customer\'s language; alerts flash and vibrate.', hi: 'Grahak ki baat bade akshar mein dikhti hai; aap likhte hain, phone grahak ki bhasha mein bolta hai; alert chamakte aur kaanpte hain.' }, status: 'working', screen: 'deaf-mode', say: 'deaf mode chalu karo' },
  { id: 'sign-speak', row: 0, icon: 'sign-speak', name: 'Sign Speak', line: { en: 'Show numbers, yes and no with your hand to the camera; the phone says them aloud in the customer\'s language. Simple counting signs, not full sign language.', hi: 'Camera ko haath se number, haan aur na dikhaiye; phone grahak ki bhasha mein bolta hai. Seedhe ginti ke ishaare, poori sign language nahi.' }, status: 'working', screen: 'sign-speak', say: 'sign speak chalu karo' },
  { id: 'head-control', row: 0, icon: 'head-control', name: 'Head Control', line: { en: 'Turn your head to move the pointer, close your eyes for a moment to tap, smile to say yes. The camera stays on this device.', hi: 'Sir ghumaane se pointer chalta hai, aankh thodi der band karne se button dabta hai, muskaan se haan. Camera isi device par rehta hai.' }, status: 'working', screen: 'access', say: 'head control chalu karo' },
  { id: 'no-text', row: 0, icon: 'no-text', name: 'No-Text Mode', line: { en: 'The whole shop in pictures and voice: big picture tiles that say their name; no reading needed.', hi: 'Poori dukaan tasveer aur awaaz mein: badi tasveer wali tiles jo apna naam bolti hain; padhna zaroori nahi.' }, status: 'working', screen: 'access', say: 'no text mode chalu karo' },
  { id: 'live-brain', row: 0, icon: 'cpu', name: 'Live Brain', line: { en: 'Each real step of a command: heard, checked, tool, database, screen, with times.', hi: 'Command ka har asli kadam: suna, jaancha, tool, database, screen, samay ke saath.' }, status: 'working', screen: 'command', say: 'dikhao kaise kaam karti ho' },
  { id: 'memory', row: 0, icon: 'archive', name: 'Memory', line: { en: 'Remembers usual items and names; it only suggests, never fills a write.', hi: 'Aam cheezein aur naam yaad rakhta hai; sirf sujhaav deta hai, khud kuch nahi bharta.' }, status: 'working', screen: 'command', say: 'kya yaad hai' },
  { id: 'gemini-live', row: 0, icon: '🤖', name: 'Zubaan Command (Gemini Live)', line: { en: 'Talk to Gemini Live; it opens screens with tools. Real mic not checked.', hi: 'Gemini Live se baat; tools se screen kholta hai. Asli mic par jaancha nahi.' }, status: 'progress', say: 'command kholo' },
  { id: 'pip', row: 0, icon: '🪟', name: 'Floating pill', line: { en: 'Not wired yet.', hi: 'Abhi joda nahi gaya.' }, status: 'progress', say: '–' },
  { id: 'errands', row: 0, icon: '👛', name: 'Errands (Kiski Jeb?)', line: { en: 'Maths and tests only; not built.', hi: 'Sirf hisaab aur test; bana nahi.' }, status: 'progress', say: '–' },
  { id: 'supplier', row: 0, icon: '📦', name: 'Supplier page, receptionist, Naap', line: { en: 'Not built.', hi: 'Bana nahi.' }, status: 'progress', say: '–' },
];

/** Order of the home rows: the demo's working features first, then the other working ones, then the ones in progress. */
export const HOME_ROW_ORDER = ['records', 'smart-cut', 'design-lock', 'picture-bill', 'blindfold', 'deaf-mode', 'sign-speak', 'head-control', 'no-text', 'ek-sauda', 'awaaz-order', 'bill-check', 'worker-wages', 'ledger', 'daily-hisaab', 'baatcheet', 'chainmind', 'futuresight', 'service-dna', 'visual', 'anuvaad', 'live-brain', 'memory'];

/** The /api/stats number a row shows (a real DB count) and its unit. */
export const HOME_ROW_STAT: Record<string, { key: string; unit: { en: string; hi: string }; money?: boolean }> = {
  'home-stats': { key: 'openPromises', unit: { en: 'open orders', hi: 'khule order' } },
  'voice-order': { key: 'counts.orders', unit: { en: 'orders', hi: 'order' } },
  ledger: { key: 'toCollect', unit: { en: 'to collect', hi: 'lena baaki' }, money: true },
  'order-detail': { key: 'counts.events', unit: { en: 'records', hi: 'record' } },
  chainmind: { key: 'counts.parts', unit: { en: 'parts', hi: 'parts' } },
  futuresight: { key: 'itemsAtRisk', unit: { en: 'at risk (anumaan)', hi: 'risk (anumaan)' } },
  visual: { key: 'counts.specs', unit: { en: 'specs', hi: 'naap' } },
  dispute: { key: 'counts.disputes', unit: { en: 'disputes', hi: 'vivaad' } },
  'service-dna': { key: 'counts.service', unit: { en: 'entries', hi: 'entry' } },
  'daily-hisaab': { key: 'dueThisWeek', unit: { en: 'with a due date', hi: 'tareekh wale' } },
  baatcheet: { key: 'counts.slips', unit: { en: 'slips', hi: 'slip' } },
  'shop-window': { key: 'counts.products', unit: { en: 'products', hi: 'product' } },
  'shop-pages': { key: 'counts.requests', unit: { en: 'requests', hi: 'request' } },
  galla: { key: 'counts.cash', unit: { en: 'cash rows', hi: 'galla entry' } },
  'baat-pakki': { key: 'counts.deals', unit: { en: 'deals', hi: 'saude' } },
  panch: { key: 'counts.settlements', unit: { en: 'settlements', hi: 'faisle' } },
  phone: { key: 'counts.contacts', unit: { en: 'contacts', hi: 'contact' } },
  'customer-link': { key: 'counts.links', unit: { en: 'links', hi: 'link' } },
  'saakh-share': { key: 'counts.shares', unit: { en: 'shares', hi: 'share' } },
  'hash-chain': { key: 'counts.events', unit: { en: 'events', hi: 'event' } },
  memory: { key: 'counts.memory', unit: { en: 'entries', hi: 'yaad' } },
};

/** Home rows in display order. */
export function homeRows(): HomeFeature[] {
  const byId = new Map(HOME_FEATURES.map((f) => [f.id, f]));
  const first = HOME_ROW_ORDER.map((id) => byId.get(id)).filter((f): f is HomeFeature => Boolean(f) && f!.status === 'working');
  const rest = HOME_FEATURES.filter((f) => f.status === 'working' && !first.includes(f));
  const progress = [...HOME_ROW_ORDER.map((id) => byId.get(id)).filter((f): f is HomeFeature => Boolean(f) && f!.status !== 'working'), ...HOME_FEATURES.filter((f) => f.status !== 'working' && !HOME_ROW_ORDER.includes(f.id))];
  return [...first, ...rest, ...progress];
}
