// shared/modules.ts — Single source of truth for all Zubaan modules
// The router, client route table, left rail, home rows, help command and fixtures derive from this.

export interface ModuleDefinition {
  id: string;
  route: string;
  labels: {
    en: string;
    hi: string;
    kn: string;
    mr: string;
  };
  aliases: string[];
  functionalKeywords: string[];
  voiceHints: {
    en: string;
    hi: string;
    hinglish: string;
  };
  description: string;
  indexMarker?: string;
  unitLabel?: string;
}

export const MODULE_REGISTRY: ModuleDefinition[] = [
  {
    id: 'home',
    route: '/',
    labels: {
      en: 'Home',
      hi: 'होम',
      kn: 'ಮುಖಪುಟ',
      mr: 'मुख्यपृष्ठ',
    },
    aliases: ['home', 'ghar', 'होम', 'घर', 'main', 'dashboard', 'shuru'],
    functionalKeywords: ['home screen', 'dashboard', 'wapas', 'peeche', 'back'],
    voiceHints: {
      en: 'say: go home',
      hi: 'बोलो: होम पर जाओ',
      hinglish: 'bolo: home pe jao',
    },
    description: 'Overview of open promises, items at risk, and business receivables.',
  },
  {
    id: 'promise-ledger',
    route: '/promise-ledger',
    labels: {
      en: 'Promise Ledger',
      hi: 'प्रॉमिस लेजर',
      kn: 'ಭರವಸೆ ಲೆಡ್ಜರ್',
      mr: 'वचन लेजर',
    },
    aliases: [
      'promise ledger', 'promise', 'ledger', 'order ledger', 'order book',
      'प्रॉमिस लेजर', 'प्रॉमिस', 'लेजर', 'promiseledger', 'promisledgr',
      'promise ladger', 'promis ledger',
    ],
    functionalKeywords: [
      'order', 'orders', 'commitment', 'commitments', 'advance', 'balance',
      'baaqi', 'payment', 'tareekh', 'due date', 'history', 'replay',
      'verify', 'dono ne maana', 'naya order',
    ],
    voiceHints: {
      en: 'say: open Promise Ledger',
      hi: 'बोलो: प्रॉमिस लेजर खोलिए',
      hinglish: 'bolo: Promise Ledger pe jao',
    },
    description: 'Order, advance, balance and the customer\'s own "haan", with every version kept.',
    indexMarker: '/0.1',
    unitLabel: 'promises',
  },
  {
    id: 'chainmind',
    route: '/chainmind',
    labels: {
      en: 'ChainMind',
      hi: 'चेनमाइंड',
      kn: 'ಚೈನ್ ಮೈಂಡ್',
      mr: 'चेनमाइंड',
    },
    aliases: [
      'chainmind', 'chain mind', 'chen mind', 'chenmind', 'chainminde',
      'चेनमाइंड', 'चेन माइंड', 'चैन माइंड', 'चेनमाइन्ड', 'चैनमाइन्ड',
    ],
    functionalKeywords: [
      'dependency', 'dependencies', 'part', 'parts', 'supplier', 'blocked',
      'ruke', 'nahi aaya', 'spare', 'spares', 'material', 'fabric',
      'brake pad', 'chain set', 'supply', 'blocked orders',
    ],
    voiceHints: {
      en: 'say: open ChainMind',
      hi: 'बोलो: चेनमाइंड खोलिए',
      hinglish: 'bolo: ChainMind kholiye',
    },
    description: 'Links each order to the parts and tasks it depends on.',
    indexMarker: '/0.2',
    unitLabel: 'blocked',
  },
  {
    id: 'futuresight',
    route: '/futuresight',
    labels: {
      en: 'FutureSight',
      hi: 'फ्यूचरसाइट',
      kn: 'ಫ್ಯೂಚರ್ ಸೈಟ್',
      mr: 'फ्युचरसाइट',
    },
    aliases: [
      'futuresight', 'future sight', 'future site', 'futuresite',
      'फ्यूचरसाइट', 'फ्यूचर साइट', 'फ्यूचर साइट्स', 'फ्यूचरसाईट', 'फ्यूचरसाइट्स',
    ],
    functionalKeywords: [
      'risk', 'anumaan', 'delay', 'delays', 'late', 'deadline',
      'kya due hai', 'forecast', 'items at risk', 'at risk',
      'kaun kaun se kaam ruke', 'delayed', 'risk dikhao', 'order mein risk', 'mein risk',
    ],
    voiceHints: {
      en: 'say: open FutureSight',
      hi: 'बोलो: फ्यूचरसाइट खोलिए',
      hinglish: 'bolo: FutureSight kholiye',
    },
    description: 'Possible delays, with the reason, early enough to act.',
    indexMarker: '/0.3',
    unitLabel: 'anumaan',
  },
  {
    id: 'visual-promise',
    route: '/visual-promise',
    labels: {
      en: 'VisualPromise',
      hi: 'विज़ुअल प्रॉमिस',
      kn: 'ವಿಶುವಲ್ ಪ್ರಾಮಿಸ್',
      mr: 'व्हिज्युअल प्रॉमिस',
    },
    aliases: [
      'visual promise', 'visualpromise', 'visual promis', 'visul promise',
      'विजुअल प्रॉमिस', 'विज़ुअल प्रॉमिस', 'विजुअलप्रॉमिस', 'विज़ुअलप्रॉमिस',
      'विजुअल', 'विज़ुअल',
    ],
    functionalKeywords: [
      'spec', 'specs', 'specification', 'design', 'colour', 'color',
      'collar', 'sleeve', 'finish', 'cut', 'fabric design', 'kurta design',
      'suit design', 'measurements', 'naap',
    ],
    voiceHints: {
      en: 'say: open VisualPromise',
      hi: 'बोलो: विज़ुअल प्रॉमिस खोलो',
      hinglish: 'bolo: VisualPromise kholo',
    },
    description: 'Colour, cut and finish agreed before work begins.',
    indexMarker: '/0.4',
    unitLabel: 'specs',
  },
  {
    id: 'dispute-twin',
    route: '/dispute-twin',
    labels: {
      en: 'DisputeTwin',
      hi: 'डिस्प्यूट ट्विन',
      kn: 'ಡಿಸ್ಪ್ಯೂಟ್ ಟ್ವಿನ್',
      mr: 'डिस्प्यूट ट्विन',
    },
    aliases: [
      'dispute twin', 'disputetwin', 'dispute', 'disput twin',
      'डिस्प्यूट ट्विन', 'डिस्प्यूटट्विन', 'डिस्प्यूट',
    ],
    functionalKeywords: [
      'dispute', 'disputes', 'jhagda', 'vivaad', 'dono versions',
      'reconciliation', 'conflict', 'alag bol rahe', 'resolution propose',
      'dispute band', 'vivaad check',
    ],
    voiceHints: {
      en: 'say: show dispute',
      hi: 'बोलो: गुप्ता जी का डिस्प्यूट दिखाओ',
      hinglish: 'bolo: Gupta ji ka dispute dikhao',
    },
    description: 'Both accounts side by side with voice clips. Zubaan never takes sides.',
    indexMarker: '/0.5',
    unitLabel: 'open',
  },
  {
    id: 'service-dna',
    route: '/service-dna',
    labels: {
      en: 'ServiceDNA',
      hi: 'सर्विस डीएनए',
      kn: 'ಸರ್ವಿಸ್ ಡಿಎನ್ಎ',
      mr: 'सर्व्हिस डीएनए',
    },
    aliases: [
      'service dna', 'servicedna', 'service d n a', 'servis dna',
      'सर्विस डीएनए', 'सर्विस डी एन ए', 'सर्विसडिस्क', 'सर्विस डी.एन.ए.',
    ],
    functionalKeywords: [
      'service', 'repair', 'bike ki history', 'asset', 'assets',
      'last kab aayi', 'maintenance', 'past service', 'service entry',
      'service record', 'repair history', 'asset repair', 'asset repair history', 'splendor',
    ],
    voiceHints: {
      en: 'say: show service history',
      hi: 'बोलो: राहुल की बाइक की हिस्ट्री',
      hinglish: 'bolo: Rahul ki bike ki history',
    },
    description: 'What you did on this machine last time, without asking the customer to remember.',
    indexMarker: '/0.6',
    unitLabel: 'records',
  },
  {
    id: 'daily-hisaab',
    route: '/daily-hisaab',
    labels: {
      en: 'Daily Accounts',
      hi: 'डेली हिसाब',
      kn: 'ದೈನಂದಿನ ಲೆಕ್ಕ',
      mr: 'दैनिक हिशोब',
    },
    aliases: ['daily accounts', 'accounts', 
      'daily hisaab', 'dailyhisaab', 'hisaab', 'hisaab kitaab', 'hisab',
      'daily hisab', 'डेली हिसाब', 'हिसाब', 'आज का हिसाब', 'aaj ka hisaab',
    ],
    functionalKeywords: [
      'hisaab', 'aaj ka hisaab', 'jama', 'baaqi', 'booked',
      'total collection', 'daily collection', 'accounting', 'hisab',
    ],
    voiceHints: {
      en: 'say: show daily hisaab',
      hi: 'बोलो: आज का हिसाब',
      hinglish: 'bolo: aaj ka hisaab',
    },
    description: 'Real-time accounting ledger totaling advances collected, receivables and bookings.',
    indexMarker: '/0.7',
    unitLabel: 'hisaab',
  },
  {
    id: 'baatchet',
    route: '/baatchet',
    labels: {
      en: 'Customer Chats',
      hi: 'बातचीत',
      kn: 'ಬಾತ್ಚೀಟ್',
      mr: 'बातचीत',
    },
    aliases: ['customer chats', 'customer chat', 'baatchet', 'baat chet', 'slip', 'बातचीत', 'slip dikhao', 'chats'],
    functionalKeywords: ['baatchet', 'slip', 'customer reply', 'kya kaha', 'search slip'],
    voiceHints: {
      en: 'say: open baatchet',
      hi: 'बोलो: बातचीत खोलो',
      hinglish: 'bolo: baatchet kholo',
    },
    description: 'One searchable record per order: every owner statement and customer reply, in Hindi and English.',
    indexMarker: '/0.8',
    unitLabel: 'slips',
  },
  {
    id: 'anuvaad',
    route: '/anuvaad',
    labels: {
      en: 'Live Translator',
      hi: 'अनुवाद',
      kn: 'ಅನುವಾದ',
      mr: 'भाषांतर',
    },
    aliases: ['live translator', 'anuvaad', 'anuwaad', 'anuvad', 'translator', 'translation', 'अनुवाद', 'ಅನುವಾದ', 'भाषांतर'],
    functionalKeywords: ['translate', 'anuvaad', 'dusri bhasha', 'customer language'],
    voiceHints: {
      en: 'say: open anuvaad',
      hi: 'बोलो: अनुवाद खोलो',
      hinglish: 'bolo: anuvaad kholo',
    },
    description: 'Live translator between owner and customer, through Gemini. Amounts and dates checked by code. Nothing saved.',
    indexMarker: '/0.9',
    unitLabel: 'turns',
  },
  {
    id: 'shop',
    route: '/shop',
    labels: { en: 'Sell by Voice', hi: 'बोलो और बेचो', kn: 'ಹೇಳಿ ಮಾರಿ', mr: 'बोला आणि विका' },
    aliases: ['bolo aur becho', 'sell by voice', 'shop window', 'online dukaan', 'meri dukaan', 'बोलो और बेचो', 'ಹೇಳಿ ಮಾರಿ', 'बोला आणि विका'],
    functionalKeywords: ['naya product', 'products', 'order request', 'online shop'],
    voiceHints: { en: 'say: naya product', hi: 'बोलो: नया प्रोडक्ट', hinglish: 'bolo: naya product' },
    description: 'Voice shop window: photo + spoken description -> product page; visitors order by voice; requests need your "haan".',
    indexMarker: '/1.0',
    unitLabel: 'products',
  },
  {
    id: 'galla',
    route: '/galla',
    labels: { en: 'Cash Count', hi: 'गल्ला मिलान', kn: 'ಗಲ್ಲಾ ಮಿಲನ', mr: 'गल्ला मिलान' },
    aliases: ['galla milan', 'galla', 'cash count', 'गल्ला मिलान', 'ಗಲ್ಲಾ ಮಿಲನ', 'गल्ला'],
    functionalKeywords: ['galla', 'cash count', 'chillar', 'notes count'],
    voiceHints: { en: 'say: galla gino', hi: 'बोलो: गल्ला गिनो', hinglish: 'bolo: galla gino' },
    description: 'Count the cash drawer by voice; compares with the day\'s records and explains a difference. No AI.',
    indexMarker: '/1.1',
    unitLabel: 'notes',
  },
  {
    id: 'baat-pakki',
    route: '/baat-pakki',
    labels: { en: 'Deal Confirm', hi: 'बात पक्की', kn: 'ಮಾತು ಪಕ್ಕಾ', mr: 'बात पक्की' },
    aliases: ['baat pakki', 'deal confirm', 'confirm deal', 'sauda', 'deal', 'बात पक्की', 'ಮಾತು ಪಕ್ಕಾ'],
    functionalKeywords: ['sauda', 'haggle', 'mol bhav', 'deal'],
    voiceHints: { en: 'say: listen to the deal', hi: 'बोलो: सौदा सुनो', hinglish: 'bolo: sauda suno' },
    description: 'Listens to a haggle; code works out the final terms and asks what is unclear; your "haan" makes the order.',
    indexMarker: '/1.2',
    unitLabel: 'deals',
  },
  {
    id: 'ek-sauda',
    route: '/ek-sauda',
    labels: { en: 'Counter Interpreter', hi: 'काउंटर दुभाषिया', kn: 'ಕೌಂಟರ್ ದುಭಾಷಿ', mr: 'काउंटर दुभाषी' },
    aliases: ['do zubaan ek sauda', 'do zubaan', 'ek sauda', 'interpreter', 'counter interpreter', 'dubhashiya', 'दो ज़ुबान', 'दो ज़ुबान एक सौदा', 'दुभाषिया'],
    functionalKeywords: ['interpreter', 'interpret', 'customer language', 'dubhashiya'],
    voiceHints: { en: 'say: start interpreter', hi: 'बोलो: इंटरप्रेटर शुरू', hinglish: 'bolo: interpreter shuru' },
    description: 'Counter interpreter: both sides speak their own language; code checks every number, then both confirm the deal.',
    indexMarker: '/1.3',
    unitLabel: 'turns',
  },
  {
    id: 'awaaz-order',
    route: '/awaaz-order',
    labels: { en: 'Voice Note Orders', hi: 'वॉइस नोट ऑर्डर', kn: 'ವಾಯ್ಸ್ ನೋಟ್ ಆರ್ಡರ್', mr: 'व्हॉइस नोट ऑर्डर' },
    aliases: ['awaaz ka order', 'awaaz order', 'voice note', 'voice notes', 'voice note order', 'आवाज़ का ऑर्डर', 'वॉइस नोट'],
    functionalKeywords: ['voice note', 'voice message', 'audio note', 'whatsapp voice'],
    voiceHints: { en: 'say: check this voice note', hi: 'बोलो: voice note check karo', hinglish: 'bolo: voice note check karo' },
    description: 'Customer voice notes become draft orders: code works out dates and totals; your yes saves it.',
    indexMarker: '/1.4',
    unitLabel: 'notes',
  },
  {
    id: 'bill-check',
    route: '/bill-check',
    labels: { en: 'Bill Check', hi: 'बिल जाँच', kn: 'ಬಿಲ್ ಪರಿಶೀಲನೆ', mr: 'बिल तपासणी' },
    aliases: ['bill check', 'bill jaanch', 'bill janch', 'check this bill', 'check the bill', 'supplier bill', 'बिल जाँच', 'बिल जांच', 'yeh bill dekho'],
    functionalKeywords: ['bill', 'invoice', 'quote', 'supplier bill', 'overcharge'],
    voiceHints: { en: 'say: check this bill', hi: 'बोलो: बिल जाँच', hinglish: 'bolo: bill jaanch karo' },
    description: 'Show a supplier bill to the camera; code checks the maths, quantities, past rates, dates and duplicates.',
    indexMarker: '/1.5',
    unitLabel: 'bills',
  },
  {
    id: 'worker-wages',
    route: '/worker-wages',
    labels: { en: 'Worker Wages', hi: 'कारीगर मज़दूरी', kn: 'ಕೆಲಸಗಾರರ ಕೂಲಿ', mr: 'कारागीर मजुरी' },
    aliases: ['worker wages', 'karigar hisaab', 'karigar hisab', 'karigar mazdoori', 'workers', 'wages', 'कारीगर हिसाब', 'कारीगर मज़दूरी', 'mazdoori'],
    functionalKeywords: ['worker', 'karigar', 'wages', 'piece rate', 'mazdoori', 'advance'],
    voiceHints: { en: 'say: what do I owe Ramesh this week', hi: 'बोलो: रमेश को कितना देना है', hinglish: 'bolo: Ramesh ko kitna dena hai' },
    description: 'Log piece-work by voice; code computes wages; each worker confirms from a link.',
    indexMarker: '/1.6',
    unitLabel: 'workers',
  },
  {
    id: 'records',
    route: '/records',
    labels: { en: 'Records', hi: 'रिकॉर्ड्स', kn: 'ದಾಖಲೆಗಳು', mr: 'नोंदी' },
    aliases: ['records', 'database', 'main database', 'open database', 'database kholo', 'records dikhao', 'open records', 'sab records', 'रिकॉर्ड्स', 'डेटाबेस', 'saara hisaab'],
    functionalKeywords: ['records', 'database', 'all orders', 'all payments', 'export'],
    voiceHints: { en: 'say: open database', hi: 'बोलो: डेटाबेस खोलो', hinglish: 'bolo: database kholo' },
    description: 'The whole shop in one read-only place: orders, payments, customers, suppliers, workers, activity.',
    indexMarker: '/1.7',
    unitLabel: 'records',
  },
  {
    id: 'settings',
    route: '/settings',
    labels: {
      en: 'Settings',
      hi: 'सेटिंग्स',
      kn: 'ಸೆಟ್ಟಿಂಗ್ಸ್',
      mr: 'सेटिंग्ज',
    },
    aliases: ['settings', 'setting', 'सेटिंग्स', 'सेटिंग', 'config', 'demo reset'],
    functionalKeywords: ['settings', 'demo reset', 'reset demo', 'provider', 'base url'],
    voiceHints: {
      en: 'say: open settings',
      hi: 'बोलो: सेटिंग्स खोलो',
      hinglish: 'bolo: settings kholo',
    },
    description: 'Configure speech recognition providers, public base URL and instant demo state reset.',
  },
  {
    id: 'voice-test',
    route: '/voice-test',
    labels: {
      en: 'Voice Diagnostics',
      hi: 'वॉयस टेस्ट',
      kn: 'ಧ್ವನಿ ಪರೀಕ್ಷೆ',
      mr: 'व्हॉइस टेस्ट',
    },
    aliases: ['voice test', 'voicetest', 'debug', 'debug dikhao', 'voice diagnostics', 'वॉयस टेस्ट'],
    functionalKeywords: ['voice test', 'debug', 'mic test', 'diagnostics'],
    voiceHints: {
      en: 'say: open voice test',
      hi: 'बोलो: डिबग दिखाओ',
      hinglish: 'bolo: debug dikhao',
    },
    description: 'Hardware, microphone, concurrency and SpeechRecognition test diagnostics.',
  },
  {
    id: 'checklist',
    route: '/checklist',
    labels: {
      en: 'Checklist',
      hi: 'चेकलिस्ट',
      kn: 'ಪರಿಶೀಲನಾಪಟ್ಟಿ',
      mr: 'चेकलिस्ट',
    },
    aliases: ['checklist', 'test checklist', 'चेकलिस्ट', 'check list'],
    functionalKeywords: ['checklist', 'feature test', 'test guide'],
    voiceHints: {
      en: 'say: open checklist',
      hi: 'बोलो: चेकलिस्ट खोलो',
      hinglish: 'bolo: checklist kholo',
    },
    description: 'Interactive test runner for verifying every feature and voice phrase.',
  },
];

export function getModuleById(id: string): ModuleDefinition | undefined {
  return MODULE_REGISTRY.find((m) => m.id === id);
}

export function getAllModuleIds(): string[] {
  return MODULE_REGISTRY.map((m) => m.id);
}
