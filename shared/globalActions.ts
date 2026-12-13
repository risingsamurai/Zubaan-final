// shared/globalActions.ts — Global voice actions available on every screen
import { MODULE_REGISTRY } from './modules.js';
import type { VoiceAction } from './actionRegistry.js';

export const GLOBAL_ACTIONS: VoiceAction[] = [
  // Navigation — home/back
  {
    id: 'global.home',
    labels: { en: 'Go Home', hi: 'होम पर जाओ' },
    aliases: ['home', 'ghar', 'wapas home', 'home pe jao', 'main page', 'होम', 'घर', 'मुख्यपृष्ठ', 'ಮುಖಪುಟ'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-home',
  },
  {
    id: 'global.back',
    labels: { en: 'Go Back', hi: 'पीछे जाओ' },
    aliases: ['peeche jao', 'back', 'wapas', 'go back', 'पीछे जाओ', 'वापस', 'पीछे', 'ಹಿಂದೆ'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-back',
  },
  {
    id: 'global.error-retry',
    labels: { en: 'Retry Screen', hi: 'फिर कोशिश करें' },
    aliases: ['phir koshish karein', 'phir koshish karo', 'retry', 'फिर कोशिश करें'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'error-retry',
  },
  {
    id: 'global.typed-input',
    labels: { en: 'Type Command', hi: 'कमांड टाइप करो' },
    aliases: ['type karo', 'type command', 'typed command'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'typed-command-input',
  },
  {
    id: 'global.brain-ai',
    labels: { en: 'AI Mode', hi: 'एआई मोड' },
    aliases: ['ai mode karo', 'ai mode on karo', 'ai mode'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-brain-ai',
  },
  {
    id: 'global.brain-classic',
    labels: { en: 'Classic Mode', hi: 'क्लासिक मोड' },
    aliases: ['classic mode karo', 'classic mode on karo', 'classic mode'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-brain-classic',
  },
  {
    id: 'global.brain-auto',
    labels: { en: 'Auto Mode', hi: 'ऑटो मोड' },
    aliases: ['auto mode karo', 'auto mode on karo', 'auto mode'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-brain-auto',
  },
  {
    id: 'global.brain-chip',
    labels: { en: 'Brain Status', hi: 'ब्रेन स्टेटस' },
    aliases: ['brain status', 'brain chip', 'controller status'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'nav-brain-chip',
  },
  {
    id: 'global.clarification-option',
    labels: { en: 'Pick Option', hi: 'विकल्प चुनो' },
    aliases: ['pehla option', 'doosra option', 'option chuno'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'clarification-option',
  },
  {
    id: 'global.undo',
    labels: { en: 'Undo', hi: 'वापस करो' },
    aliases: ['undo', 'wapas karo', 'अंडू', 'वापस करो', 'undo karo'],
    category: 'global',
    consequential: false,
  },

  // Scroll
  {
    id: 'global.scroll-down',
    labels: { en: 'Scroll Down', hi: 'नीचे स्क्रॉल करो' },
    aliases: ['neeche', 'neeche scroll karo', 'scroll down', 'down', 'नीचे', 'नीचे जाओ', 'ಕೆಳಗೆ'],
    category: 'scroll',
    consequential: false,
  },
  {
    id: 'global.scroll-up',
    labels: { en: 'Scroll Up', hi: 'ऊपर स्क्रॉल करो' },
    aliases: ['upar', 'upar scroll karo', 'scroll up', 'up', 'ऊपर', 'ऊपर जाओ', 'ಮೇಲೆ'],
    category: 'scroll',
    consequential: false,
  },
  {
    id: 'global.scroll-top',
    labels: { en: 'Scroll to Top', hi: 'टॉप पर जाओ' },
    aliases: ['top par jao', 'sabse upar', 'scroll to top', 'top', 'टॉप पर जाओ', 'सबसे ऊपर'],
    category: 'scroll',
    consequential: false,
  },

  // Session
  {
    id: 'global.stop',
    labels: { en: 'Stop Session', hi: 'सेशन बंद करो' },
    aliases: ['band karo', 'stop', 'ruko', 'बंद करो', 'रुको', 'बंद', 'ನಿಲ್ಲಿ', 'थांबा'],
    category: 'global',
    consequential: false,
  },
  {
    id: 'global.help',
    labels: { en: 'Help', hi: 'मदद' },
    aliases: ['help', 'madad', 'madad karo', 'kya kar sakte ho', 'yeh kya hai', 'ye kya hai', 'what is this', 'मदद', 'क्या कर सकते हो', 'यह क्या है', 'ಸಹಾಯ', 'ಇದು ಏನು', 'मदत', 'हे काय आहे'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-help',
  },

  // Ask your shop — the answer card (shown after "aaj kitna kamaya", "Ravi ka kitna baaki hai" …)
  // Phone Karega — the call card (any screen). "call band karo" itself is handled before the registry.
  { id: 'global.call-dial-yes', labels: { en: 'Place the call', hi: 'कॉल लगाओ' }, aliases: ['call ke liye haan', 'yes place the call'], category: 'global', consequential: false, dataVoiceId: 'call-dial-yes' },
  { id: 'global.call-dial-no', labels: { en: 'Do not call', hi: 'कॉल मत करो' }, aliases: ['call mat karo', 'do not call'], category: 'global', consequential: false, dataVoiceId: 'call-dial-no' },
  { id: 'global.call-hangup', labels: { en: 'End call', hi: 'कॉल बंद करो' }, aliases: ['call khatam karo', 'end call button'], category: 'global', consequential: false, dataVoiceId: 'call-hangup' },
  { id: 'global.call-ripple', labels: { en: 'Update ChainMind from the call', hi: 'ChainMind अपडेट करो' }, aliases: ['chainmind update karo', 'update chainmind'], category: 'global', consequential: false, dataVoiceId: 'call-ripple' },
  { id: 'global.call-close', labels: { en: 'Close call card', hi: 'कॉल कार्ड बंद करो' }, aliases: ['call card band karo', 'close call card'], category: 'global', consequential: false, dataVoiceId: 'call-close' },
  { id: 'global.panch-close', labels: { en: 'Close Panch', hi: 'पंच बंद करो' }, aliases: ['panch band button', 'close panch button'], category: 'global', consequential: false, dataVoiceId: 'panch-close' },
  { id: 'global.panch-done', labels: { en: 'My side is done', hi: 'बस, बात खत्म' }, aliases: ['bas button', 'side done'], category: 'global', consequential: false, dataVoiceId: 'panch-done' },
  { id: 'global.panch-play', labels: { en: 'Play the customer clip', hi: 'क्लिप सुनाओ' }, aliases: ['clip button', 'play customer clip'], category: 'global', consequential: false, dataVoiceId: 'panch-play' },
  { id: 'global.panch-option', labels: { en: 'Choose a way forward', hi: 'रास्ता चुनो' }, aliases: ['rasta chuno button', 'choose option button'], category: 'global', consequential: false, dataVoiceId: 'panch-option' },
  { id: 'global.panch-yes', labels: { en: 'Yes to Panch', hi: 'पंच को हाँ' }, aliases: ['panch haan button'], category: 'global', consequential: false, dataVoiceId: 'panch-yes' },
  { id: 'global.panch-no', labels: { en: 'No to Panch', hi: 'पंच को ना' }, aliases: ['panch nahi button'], category: 'global', consequential: false, dataVoiceId: 'panch-no' },
  { id: 'global.call-fallback-wa', labels: { en: 'Ask on WhatsApp instead', hi: 'WhatsApp से पूछो' }, aliases: ['whatsapp se pucho', 'ask on whatsapp'], category: 'global', consequential: false, dataVoiceId: 'call-fallback-wa' },
  { id: 'global.shop-badge', labels: { en: 'New order requests', hi: 'नए ऑर्डर रिक्वेस्ट' }, aliases: ['naye request dikhao', 'order requests'], category: 'global', consequential: false, dataVoiceId: 'shop-badge' },
  { id: 'global.nav-command', labels: { en: 'Open Zubaan Command', hi: 'ज़ुबान कमांड खोलो' }, aliases: ['command kholo', 'zubaan command', 'open command'], category: 'global', consequential: false, dataVoiceId: 'nav-command' },
  { id: 'global.cmd-exit', labels: { en: 'Exit Command', hi: 'कमांड से बाहर' }, aliases: ['bahar jao', 'exit command'], category: 'global', consequential: false, dataVoiceId: 'cmd-exit' },
  { id: 'global.cmd-suggest', labels: { en: 'Suggested next step', hi: 'सुझाया कदम' }, aliases: ['suggestion button'], category: 'global', consequential: false, dataVoiceId: 'cmd-suggest' },
  { id: 'global.cmd-feature', labels: { en: 'Feature circle', hi: 'फ़ीचर' }, aliases: ['feature circle button'], category: 'global', consequential: false, dataVoiceId: 'cmd-feature' },
  { id: 'global.cmd-orb', labels: { en: 'New feature circle', hi: 'नया फ़ीचर' }, aliases: ['new feature circle'], category: 'global', consequential: false, dataVoiceId: 'cmd-orb' },
  // access layers drawn over every screen (Head Control pointer, No-Text picture menu, captions)
  { id: 'head-control.stop', labels: { en: 'Turn Head Control off', hi: 'हेड कंट्रोल बंद' }, aliases: ['head control band karo'], category: 'global', consequential: false, dataVoiceId: 'hc-stop' },
  { id: 'head-control.sensitivity', labels: { en: 'Head Control sensitivity', hi: 'हेड कंट्रोल संवेदनशीलता' }, aliases: ['head control sensitivity'], category: 'global', consequential: false, dataVoiceId: 'hc-sensitivity' },
  { id: 'head-control.center', labels: { en: 'Centre the pointer', hi: 'पॉइंटर बीच में' }, aliases: ['center pointer', 'pointer beech mein'], category: 'global', consequential: false, dataVoiceId: 'hc-center' },
  { id: 'no-text.tile', labels: { en: 'Picture tile', hi: 'तस्वीर' }, aliases: ['picture tile'], category: 'global', consequential: false, dataVoiceId: 'nt-tile' },
  { id: 'no-text.open', labels: { en: 'Open the picture menu', hi: 'तस्वीर मेनू' }, aliases: ['picture menu', 'tasveer menu'], category: 'global', consequential: false, dataVoiceId: 'nt-open' },
  { id: 'no-text.close', labels: { en: 'Close the picture menu', hi: 'तस्वीर मेनू बंद' }, aliases: ['close picture menu'], category: 'global', consequential: false, dataVoiceId: 'nt-close' },
  { id: 'no-text.mode', labels: { en: 'Turn No-Text Mode off', hi: 'नो-टेक्स्ट बंद' }, aliases: ['no text band karo'], category: 'global', consequential: false, dataVoiceId: 'nt-mode' },
  { id: 'captions.hide', labels: { en: 'Hide the captions', hi: 'कैप्शन छुपाओ' }, aliases: ['captions chhupao', 'hide captions'], category: 'global', consequential: false, dataVoiceId: 'cap-hide' },
  { id: 'global.cmd-node', labels: { en: 'Plan step details', hi: 'कदम की जानकारी' }, aliases: ['yeh kya hai button', 'step details'], category: 'global', consequential: false, dataVoiceId: 'cmd-node' },
  { id: 'global.cmd-detail-close', labels: { en: 'Close details', hi: 'जानकारी बंद करो' }, aliases: ['details band karo'], category: 'global', consequential: false, dataVoiceId: 'cmd-detail-close' },
  { id: 'global.cmd-orbit', labels: { en: 'Step circle', hi: 'कदम का घेरा' }, aliases: ['step circle', 'kadam ka ghera'], category: 'global', consequential: false, dataVoiceId: 'cmd-orbit' },
  { id: 'global.cmd-transcript-open', labels: { en: 'Show transcript', hi: 'बातचीत दिखाओ' }, aliases: ['transcript dikhao', 'show transcript', 'baatcheet dikhao poori'], category: 'global', consequential: false, dataVoiceId: 'cmd-transcript-open' },
  { id: 'global.cmd-transcript-close', labels: { en: 'Close transcript', hi: 'बातचीत बंद करो' }, aliases: ['transcript band karo', 'close transcript'], category: 'global', consequential: false, dataVoiceId: 'cmd-transcript-close' },
  { id: 'global.cmd-sheet', labels: { en: 'Show or hide the screen', hi: 'स्क्रीन दिखाओ या छुपाओ' }, aliases: ['screen dikhao', 'screen chhupao', 'show screen', 'hide screen'], category: 'global', consequential: false, dataVoiceId: 'cmd-sheet' },
  { id: 'global.topbar-hide', labels: { en: 'Hide the top bar', hi: 'ऊपर की पट्टी छुपाओ' }, aliases: ['hide the top bar', 'hide top bar', 'top bar chhupao', 'upar ki patti chhupao', 'top bar band karo'], category: 'global', consequential: false, dataVoiceId: 'topbar-hide' },
  { id: 'global.topbar-show', labels: { en: 'Show the top bar', hi: 'ऊपर की पट्टी दिखाओ' }, aliases: ['show the top bar', 'show top bar', 'top bar dikhao', 'upar ki patti dikhao', 'top bar kholo'], category: 'global', consequential: false, dataVoiceId: 'topbar-show' },
  // feature pages (Part 9): the row's side sheet and the list filters
  { id: 'global.sheet-close', labels: { en: 'Close the side sheet', hi: 'साइड शीट बंद करो' }, aliases: ['close the side sheet', 'close side sheet', 'side sheet band karo', 'sheet band karo'], category: 'global', consequential: false, dataVoiceId: 'sheet-close' },
  { id: 'global.filter-all', labels: { en: 'Show all', hi: 'सब दिखाओ' }, aliases: ['show all orders', 'all orders', 'sab orders dikhao', 'saare orders dikhao'], category: 'global', consequential: false, dataVoiceId: 'zb-filter-all' },
  { id: 'global.filter-week', labels: { en: 'Due this week', hi: 'इस हफ़्ते देने वाले' }, aliases: ['due this week', 'orders due this week', 'is hafte ke orders', 'is hafte wale orders'], category: 'global', consequential: false, dataVoiceId: 'zb-filter-week' },
  { id: 'global.filter-overdue', labels: { en: 'Overdue', hi: 'देर वाले' }, aliases: ['overdue orders', 'show overdue', 'der wale orders', 'late orders dikhao'], category: 'global', consequential: false, dataVoiceId: 'zb-filter-overdue' },
  { id: 'global.filter-risk', labels: { en: 'At risk', hi: 'जोखिम वाले' }, aliases: ['at risk orders', 'orders at risk', 'risk wale orders'], category: 'global', consequential: false, dataVoiceId: 'zb-filter-risk' },
  { id: 'global.cmd-panel-toggle', labels: { en: 'Show or hide the result panel', hi: 'नतीजा पैनल दिखाओ या छुपाओ' }, aliases: ['panel dikhao', 'panel chhupao', 'show panel', 'hide panel', 'result panel'], category: 'global', consequential: false, dataVoiceId: 'cmd-panel-toggle' },
  { id: 'global.brain-replay', labels: { en: 'Replay how the last command ran', hi: 'पिछला कमांड दोबारा दिखाओ' }, aliases: ['show me how you work', 'how do you work', 'kaise kaam karti ho', 'replay', 'dobara dikhao'], category: 'global', consequential: false, dataVoiceId: 'brain-replay' },
  { id: 'global.brain-pause', labels: { en: 'Pause or resume the Live Brain', hi: 'लाइव ब्रेन रोको या चलाओ' }, aliases: ['brain roko', 'pause brain', 'resume brain', 'brain chalao'], category: 'global', consequential: false, dataVoiceId: 'brain-pause' },
  { id: 'global.brain-toggle', labels: { en: 'Expand or collapse the Live Brain', hi: 'लाइव ब्रेन छोटा या बड़ा करो' }, aliases: ['brain chhota karo', 'brain bada karo', 'collapse brain', 'expand brain'], category: 'global', consequential: false, dataVoiceId: 'brain-toggle' },
  { id: 'global.cmd-view-brain', labels: { en: 'Show the Live Brain', hi: 'लाइव ब्रेन दिखाओ' }, aliases: ['brain dikhao', 'show brain', 'live brain'], category: 'global', consequential: false, dataVoiceId: 'cmd-view-brain' },
  { id: 'global.cmd-view-result', labels: { en: 'Show the result', hi: 'नतीजा दिखाओ' }, aliases: ['nateeja dikhao', 'show result', 'result dikhao'], category: 'global', consequential: false, dataVoiceId: 'cmd-view-result' },
  { id: 'global.cmd-memory-toggle', labels: { en: 'Show or hide the memory card', hi: 'याद वाला कार्ड दिखाओ या छुपाओ' }, aliases: ['yaad dikhao', 'yaad chhupao', 'show memory', 'hide memory'], category: 'global', consequential: false, dataVoiceId: 'cmd-memory-toggle' },
  // one per memory row (cmd-memory-forget-<id>); pressing it only ASKS (a memory.forget proposal): removal needs the separate "haan", so the press itself is not consequential
  { id: 'global.cmd-memory-forget', labels: { en: 'Forget this memory', hi: 'यह बात भूल जाओ' }, aliases: ['ye bhool jao', 'forget this'], category: 'global', consequential: false, dataVoiceId: 'cmd-memory-forget-row' },
  { id: 'global.cmd-visual-close', labels: { en: 'Close the chart', hi: 'चार्ट बंद करो' }, aliases: ['chart band karo', 'close chart', 'chart hatao'], category: 'global', consequential: false, dataVoiceId: 'cmd-visual-close' },
  { id: 'global.cmd-steps-more', labels: { en: 'Show earlier steps', hi: 'पहले के कदम दिखाओ' }, aliases: ['purane kadam dikhao', 'show earlier steps', 'earlier steps'], category: 'global', consequential: false, dataVoiceId: 'cmd-steps-more' },
  { id: 'global.ask-open', labels: { en: 'Open answer', hi: 'जवाब खोलो' }, aliases: ['jawab kholo', 'answer kholo', 'open answer', 'जवाब खोलो', 'ಉತ್ತರ ತೆರೆಯಿರಿ', 'उत्तर उघडा'], category: 'global', consequential: false, dataVoiceId: 'ask-open' },
  { id: 'global.ask-close', labels: { en: 'Close answer', hi: 'जवाब बंद करो' }, aliases: ['jawab band karo', 'close answer', 'जवाब बंद करो', 'ಉತ್ತರ ಮುಚ್ಚಿ', 'उत्तर बंद करा'], category: 'global', consequential: false, dataVoiceId: 'ask-close' },
  { id: 'global.ask-pick', labels: { en: 'Pick customer', hi: 'ग्राहक चुनो' }, aliases: ['grahak chuno', 'pick customer', 'ग्राहक चुनो'], category: 'global', consequential: false, dataVoiceId: 'ask-pick' },
  { id: 'global.ask-row', labels: { en: 'Open order from answer', hi: 'जवाब वाला ऑर्डर खोलो' }, aliases: ['jawab wala order kholo', 'open order from answer'], category: 'global', consequential: false, dataVoiceId: 'ask-row' },

  // Language
  {
    id: 'global.lang-hindi',
    labels: { en: 'Switch to Hindi', hi: 'हिंदी में बदलो' },
    aliases: ['sab kuch hindi mein karo', 'hindi mein', 'hindi', 'switch hindi', 'हिंदी', 'हिंदी में', 'हिन्दी'],
    category: 'global',
    consequential: false,
  },
  {
    id: 'global.lang-english',
    labels: { en: 'Switch to English', hi: 'अंग्रेजी में बदलो' },
    aliases: ['english mein', 'english', 'switch english', 'अंग्रेजी', 'अंग्रेजी में'],
    category: 'global',
    consequential: false,
  },
  {
    id: 'global.lang-kannada',
    labels: { en: 'Switch to Kannada', hi: 'कन्नड में बदलो' },
    aliases: ['kannada mein', 'switch kannada', 'ಕನ್ನಡ', 'ಕನ್ನಡದಲ್ಲಿ'],
    category: 'global',
    consequential: false,
  },
  {
    id: 'global.lang-marathi',
    labels: { en: 'Switch to Marathi', hi: 'मराठी में बदलो' },
    aliases: ['marathi mein', 'switch marathi', 'मराठी', 'मराठी में', 'मराठी मध्ये'],
    category: 'global',
    consequential: false,
  },

  // Debug
  {
    id: 'global.debug',
    labels: { en: 'Voice Diagnostics', hi: 'डीबग दिखाओ' },
    aliases: ['debug dikhao', 'voice test', 'debug', 'diagnostics', 'डीबग दिखाओ', 'वॉयस टेस्ट'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-debug',
  },

  // Guest Voice Interaction
  {
    id: 'guest.voice-start',
    labels: { en: 'Start Guest Voice', hi: 'आवाज़ से सुनें' },
    aliases: ['awaaz se sunein', 'listen voice', 'guest listen'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'guest-voice-start',
  },
  {
    id: 'guest.retry',
    labels: { en: 'Retry Guest Action', hi: 'फिर कोशिश करें' },
    aliases: ['phir koshish karein', 'retry', 'retry response'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'guest-retry',
  },
  // Worker link page (/w/<token>): the worker taps these on their own phone; not the owner's voice session
  { id: 'worker-link.correct', labels: { en: 'Correct', hi: 'सही है' }, aliases: ['sahi hai'], category: 'global', consequential: false, dataVoiceId: 'wl-correct' },
  { id: 'worker-link.note', labels: { en: 'What is wrong', hi: 'क्या गलत है' }, aliases: ['kya galat hai'], category: 'global', consequential: false, dataVoiceId: 'wl-note' },
  { id: 'worker-link.wrong', labels: { en: 'Not correct', hi: 'सही नहीं' }, aliases: ['sahi nahi'], category: 'global', consequential: false, dataVoiceId: 'wl-wrong' },

  // QR: the scan-to-confirm code on the customer link card
  { id: 'qr.show', labels: { en: 'Show the QR', hi: 'QR दिखाओ' }, aliases: ['show the qr', 'qr dikhao', 'qr code dikhao', 'क्यूआर दिखाओ'], category: 'global', consequential: false, dataVoiceId: 'qr-show' },
  // Updates: only when the owner asks; at most 5 code-made items (read-only)
  { id: 'updates.show', labels: { en: 'Updates', hi: 'आज का अपडेट' }, aliases: ['what are the updates', 'any updates', 'kya update hai', 'aaj ka update', 'updates batao', 'क्या अपडेट है', 'ಏನು ಅಪ್‌ಡೇಟ್', 'என்ன அப்டேட்'], category: 'global', consequential: false, dataVoiceId: 'nav-updates' },
  { id: 'updates.item-overdue', labels: { en: 'Open overdue payments', hi: 'देरी वाले भुगतान खोलो' }, aliases: ['overdue kholo'], category: 'global', consequential: false, dataVoiceId: 'up-item-overdue' },
  { id: 'updates.item-due_soon', labels: { en: 'Open orders due soon', hi: 'जल्दी देने वाले ऑर्डर खोलो' }, aliases: ['aaj kal ke order kholo'], category: 'global', consequential: false, dataVoiceId: 'up-item-due_soon' },
  { id: 'updates.item-at_risk', labels: { en: 'Open orders at risk', hi: 'खतरे वाले ऑर्डर खोलो' }, aliases: ['risk wale order kholo'], category: 'global', consequential: false, dataVoiceId: 'up-item-at_risk' },
  { id: 'updates.item-confirm', labels: { en: 'Open confirmations waiting', hi: 'बाकी पुष्टि खोलो' }, aliases: ['pushti baaki kholo'], category: 'global', consequential: false, dataVoiceId: 'up-item-confirm' },
  { id: 'updates.item-inbox', labels: { en: 'Open voice notes or bills waiting', hi: 'इंतज़ार वाले नोट या बिल खोलो' }, aliases: ['voice note kholo'], category: 'global', consequential: false, dataVoiceId: 'up-item-inbox' },

  // Hisaab (accessible from anywhere)
  {
    id: 'global.hisaab',
    labels: { en: 'Daily Hisaab', hi: 'आज का हिसाब' },
    aliases: ['aaj ka hisaab', 'hisaab', 'daily hisaab', 'हिसाब', 'आज का हिसाब'],
    category: 'global',
    consequential: false,
  },

  // Confirm / Reject
  {
    id: 'confirm.yes',
    labels: { en: 'Confirm', hi: 'हाँ' },
    aliases: ['haan', 'yes', 'theek hai', 'confirm', 'हां', 'हाँ', 'हೌದು', 'होय'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'confirm-yes',
  },
  {
    id: 'confirm.no',
    labels: { en: 'Cancel / Reject', hi: 'नहीं' },
    aliases: ['nahi', 'cancel', 'reject', 'mat karo', 'नहीं', 'ಬೇಡ', 'नाही'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'confirm-no',
  },

  // Voice & Trace controls
  {
    id: 'global.mic',
    labels: { en: 'Toggle Microphone', hi: 'माइक चालू/बंद करो' },
    aliases: ['mic', 'mic toggle', 'bolo', 'suniyen', 'माइक'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-mic',
  },
  {
    id: 'global.voice-pill-mic',
    labels: { en: 'Mute / unmute mic', hi: 'माइक बंद/चालू करो' },
    aliases: ['mic mute karo', 'mute mic', 'unmute mic', 'mic chalu karo'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'voice-pill-mic',
  },
  {
    id: 'global.voice-pill-end',
    labels: { en: 'End voice session', hi: 'सेशन खत्म करो' },
    aliases: ['end session', 'session khatam karo', 'session end karo'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'voice-pill-end',
  },
  {
    // ✕ in the voice pill (moved from the old bottom bar): rejects a waiting write, like "nahi"; twice closes the session
    id: 'global.voice-pill-cancel',
    labels: { en: 'Cancel', hi: 'रद्द करो' },
    aliases: ['pill cancel'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'voice-pill-cancel',
  },
  {
    // ✓ in the voice pill (moved from the old bottom bar): the same confirm handler as "haan" and the card's Haan
    id: 'global.voice-pill-confirm',
    labels: { en: 'Confirm', hi: 'पुष्टि करो' },
    aliases: ['pill confirm'],
    category: 'global',
    consequential: true,
    dataVoiceId: 'voice-pill-confirm',
  },
  {
    // "I heard: …" (a reply that was not a clear yes/no while a write waits): big Haan — the same confirm handler as the card's Haan
    id: 'global.heard-yes',
    labels: { en: 'Yes, save it', hi: 'हाँ, सेव करो' },
    aliases: ['heard yes'],
    category: 'global',
    consequential: true,
    dataVoiceId: 'heard-yes',
  },
  {
    // "I heard: …": big Nahi — the same cancel handler as the card's Nahi
    id: 'global.heard-no',
    labels: { en: 'No, cancel it', hi: 'नहीं, रद्द करो' },
    aliases: ['heard no'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'heard-no',
  },
  {
    // the full transcript drawer under the caption strip (every turn of the session, both speakers)
    id: 'global.transcript-toggle',
    labels: { en: 'Show the full transcript', hi: 'पूरी बातचीत दिखाओ' },
    aliases: ['transcript dikhao', 'show transcript', 'poori baatcheet dikhao'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'transcript-toggle',
  },
  {
    id: 'global.trace',
    labels: { en: 'Voice Trace Panel', hi: 'ट्रेस पैनल खोलो' },
    aliases: ['trace dikhao', 'voice trace', 'show trace', 'trace'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-trace',
  },
  {
    id: 'global.trace-export-golden',
    labels: { en: 'Export Trace as Golden Case', hi: 'ट्रेस को गोल्डन केस बनाओ' },
    aliases: ['export trace as golden case', 'export trace', 'trace export golden', 'golden case banao'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'trace-export-golden',
  },
  {
    id: 'global.lang',
    labels: { en: 'Select Language', hi: 'भाषा बदलो' },
    aliases: ['bhasha badlo', 'change language', 'language'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-lang',
  },
  {
    id: 'global.wa-open',
    labels: { en: 'Open WhatsApp with this message', hi: 'यह संदेश WhatsApp में खोलो' },
    aliases: ['open whatsapp with this message', 'yeh message whatsapp mein kholo'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'wa-open',
  },
  {
    id: 'global.wa-app',
    labels: { en: 'Open in the WhatsApp app', hi: 'WhatsApp ऐप में खोलो' },
    aliases: ['open in the whatsapp app', 'whatsapp app mein kholo'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'wa-app',
  },
  {
    id: 'global.wa-cancel',
    labels: { en: 'Do not open WhatsApp', hi: 'WhatsApp मत खोलो' },
    aliases: ['do not open whatsapp', 'whatsapp mat kholo'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'wa-cancel',
  },
  {
    id: 'global.dismiss',
    labels: { en: 'Dismiss Popup', hi: 'हटाओ' },
    aliases: ['dismiss', 'hatao', 'band karo popup', 'close popup'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'global-dismiss',
  },
  {
    id: 'app.pick-suggestion',
    labels: { en: 'Pick Suggestion', hi: 'सुझाव चुनो' },
    aliases: ['pehla', 'doosra', 'teesra', 'first', 'second', 'third', '1', '2', '3'],
    category: 'global',
    consequential: false,
    dataVoiceId: 'app-pick-suggestion',
  },
];

// Generate navigation actions from MODULE_REGISTRY
export function generateNavActions(): VoiceAction[] {
  return MODULE_REGISTRY
    .filter(m => m.id !== 'home') // home is handled by global.home
    .map(m => ({
      id: `nav.${m.id}`,
      labels: { en: `Open ${m.labels.en}`, hi: `${m.labels.hi} खोलो` },
      aliases: [
        ...m.aliases,
        `${m.labels.en} kholiye`,
        `${m.labels.en} kholo`,
        `${m.labels.en} pe jao`,
        `open ${m.labels.en}`,
        `${m.labels.hi} खोलो`,
        `${m.labels.hi} खोलिए`,
      ],
      category: 'global' as const,
      consequential: false,
      dataVoiceId: `nav-${m.id}`,
    }));
}

export function getAllGlobalActions(): VoiceAction[] {
  return [...GLOBAL_ACTIONS, ...generateNavActions()];
}
