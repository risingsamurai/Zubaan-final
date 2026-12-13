// shared/i18n.ts — Internationalization strings for Zubaan
import { sayExample } from './sayExamples.js';
// All UI text and spoken replies live here. No hard-coded English in components.

import type { Language } from './types.js';

export interface I18nStrings {
  // Session
  listening: string;
  thinking: string;
  speaking: string;
  idle: string;
  sessionStarted: string;
  sessionStopped: string;
  silencePrompt: string;        // "Main sun rahi hoon" after 20s silence
  silenceTimeout: string;       // After 2 min
  retryPrompt: string;          // "Thoda dobara boliye"
  micDenied: string;
  micDeniedDetail: string;
  speechUnsupported: string;
  offline: string;
  providerFailed: string;
  noTtsVoice: string;

  // Confirmation
  confirmPrompt: string;        // "Sahi hai?"
  confirmed: string;
  rejected: string;
  expired: string;
  unclear: string;              // For unclear replies
  whatWrong: string;            // "Kya galat hai?"

  // Navigation
  home: string;
  back: string;
  help: string;
  helpIntro: string;

  // Promise Ledger
  newOrder: string;
  payment: string;
  dateChange: string;
  history: string;
  verify: string;
  verifyValid: string;
  verifyInvalid: string;
  replay: string;

  // Status labels
  statusPrivateNote: string;
  statusShared: string;
  statusAcknowledged: string;
  statusDisputed: string;
  statusNotDelivered: string;

  // Questions
  askCustomer: string;          // "Kis customer ka?"
  askAmount: string;            // "Kitne ka?"
  askDelivery: string;          // "Delivery kab?"
  askWho: string;               // "Kise bhejun?"
  whichCustomer: string;        // "Kaun [name]?"

  // Sending
  sendPrompt: string;           // "WhatsApp mein bhejne ke liye ek tap"
  linkCopied: string;
  sendFailed: string;

  // Customer page
  consentLine: string;
  customerSummary: string;
  customerApproved: string;
  customerRejected: string;

  // Modules
  promiseLedger: string;
  chainMind: string;
  futureSight: string;
  visualPromise: string;
  disputeTwin: string;
  serviceDna: string;
  jobCard: string;
  dailyHisaab: string;
  stockParts: string;
  reminders: string;
  quote: string;
  broadcast: string;

  // FutureSight
  riskLabel: string;            // "Anumaan"
  briefingTitle: string;

  // Debug
  debugPanel: string;

  // General
  cancel: string;
  save: string;
  send: string;
  close: string;
  loading: string;
  error: string;
  syncPending: string;
  connectionLost: string;

  // Spoken & Action Feedback
  notUnderstood: string;
  suggestionsPrompt: string;
  navigatedBack: string;
  orderAdded: string;
  cancelled: string;
  errorOccurred: string;
  confirmYes: string;
  confirmNo: string;
  interimWait: string;
  noVoiceNotice: string;
  helpPrompt: string;
  aiModeOn: string;
  classicModeOn: string;
  autoModeOn: string;
  aiSlowNotice: string;
  deviceVoiceCheck: string;
  testVoice: string;
  testPhrase: string;
}

const hi: I18nStrings = {
  listening: 'सुन रहे हैं',
  thinking: 'सोच रहे हैं',
  speaking: 'बोल रहे हैं',
  idle: 'तैयार',
  sessionStarted: 'सुनना शुरू',
  sessionStopped: 'बंद',
  silencePrompt: 'Main sun rahi hoon',
  silenceTimeout: 'कोई आवाज़ नहीं आई। फिर से शुरू करने के लिए बोलिए।',
  retryPrompt: 'Thoda dobara boliye',
  micDenied: 'माइक की अनुमति नहीं मिली',
  micDeniedDetail: 'ब्राउज़र सेटिंग्स में जाकर माइक की अनुमति दीजिए, फिर पेज रीफ्रेश कीजिए।',
  speechUnsupported: 'इस ब्राउज़र में आवाज़ पहचान काम नहीं करती। नीचे लिखकर बताइए।',
  offline: 'कनेक्शन नहीं है, रिकॉर्डिंग सेव हो रही है',
  providerFailed: 'आवाज़ सेवा काम नहीं कर रही, ब्राउज़र से सुन रहे हैं',
  noTtsVoice: 'इस भाषा के लिए आवाज़ उपलब्ध नहीं है',

  confirmPrompt: 'Sahi hai?',
  confirmed: 'हो गया',
  rejected: 'रद्द किया',
  expired: 'समय ख़त्म',
  unclear: 'समझ नहीं आया। हाँ या नहीं बोलिए।',
  whatWrong: 'Kya galat hai?',

  home: 'होम',
  back: 'पीछे',
  help: 'मदद',
  helpIntro: 'आप ये बोल सकते हैं:',

  newOrder: 'नया ऑर्डर',
  payment: 'पेमेंट',
  dateChange: 'तारीख़ बदलाव',
  history: 'हिस्ट्री',
  verify: 'वेरिफ़ाई',
  verifyValid: 'रिकॉर्ड सही है — सभी हैश मेल खाते हैं',
  verifyInvalid: 'रिकॉर्ड में गड़बड़ मिली — वर्ज़न {version} पर',
  replay: 'रीप्ले',

  statusPrivateNote: 'सिर्फ़ आपका नोट',
  statusShared: 'भेजा गया, जवाब नहीं',
  statusAcknowledged: 'दोनों ने माना',
  statusDisputed: 'विवाद: दो वर्ज़न',
  statusNotDelivered: 'नहीं पहुँचा',

  askCustomer: 'Kis customer ka?',
  askAmount: 'Kitne ka?',
  askDelivery: 'Delivery kab?',
  askWho: 'Kise bhejun?',
  whichCustomer: 'Kaun {name}?',

  sendPrompt: 'WhatsApp mein bhejne ke liye ek tap',
  linkCopied: 'लिंक कॉपी हो गया',
  sendFailed: 'भेजने में दिक्कत हुई',

  consentLine: 'Aapki awaaz is record mein save hogi',
  customerSummary: 'आपका सारांश',
  customerApproved: 'आपने मंज़ूर किया',
  customerRejected: 'आपने ना कहा',

  promiseLedger: 'Promise Ledger',
  chainMind: 'ChainMind',
  futureSight: 'FutureSight',
  visualPromise: 'VisualPromise',
  disputeTwin: 'DisputeTwin',
  serviceDna: 'ServiceDNA',
  jobCard: 'Job Card',
  dailyHisaab: 'Daily Hisaab',
  stockParts: 'Stock & Parts',
  reminders: 'Reminders',
  quote: 'Quote',
  broadcast: 'Broadcast',

  riskLabel: 'अनुमान',
  briefingTitle: 'सुबह का ब्रीफ़िंग',

  debugPanel: 'डीबग पैनल',

  cancel: 'रद्द करें',
  save: 'सेव करें',
  send: 'भेजें',
  close: 'बंद करें',
  loading: 'लोड हो रहा है...',
  error: 'कुछ गड़बड़ हुई',
  syncPending: 'सिंक बाकी है',
  connectionLost: 'कनेक्शन नहीं है, रिकॉर्डिंग सेव हो रही है',

  notUnderstood: 'समझ नहीं आया',
  suggestionsPrompt: 'समझ नहीं आया। क्या बोलना चाहते हैं?',
  navigatedBack: 'वापस किया',
  orderAdded: 'नया ऑर्डर जुड़ गया',
  cancelled: 'रद्द कर दिया',
  errorOccurred: 'त्रुटि हुई',
  confirmYes: 'हाँ (पुष्टि)',
  confirmNo: 'नहीं (रद्द)',
  interimWait: 'एक सेकंड...',
  noVoiceNotice: 'इस डिवाइस पर {lang} आवाज़ उपलब्ध नहीं है',
  helpPrompt: 'आप नया ऑर्डर, पेमेंट, हिस्ट्री, या कोई भी मॉड्यूल खोलने के लिए बोल सकते हैं',
  aiModeOn: 'एआई मोड चालू किया',
  classicModeOn: 'क्लासिक मोड चालू किया',
  autoModeOn: 'ऑटो मोड चालू किया',
  aiSlowNotice: 'एआई धीमा है, क्लासिक मोड इस्तेमाल हुआ',
  deviceVoiceCheck: 'डिवाइस वॉइस चेक',
  testVoice: 'टेस्ट वॉइस',
  testPhrase: 'नमस्ते, यह आवाज़ परीक्षण है',
};

const en: I18nStrings = {
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  idle: 'Ready',
  sessionStarted: 'Session started',
  sessionStopped: 'Stopped',
  silencePrompt: 'I am listening',
  silenceTimeout: 'No input detected. Tap or speak to resume.',
  retryPrompt: 'Could you say that again?',
  micDenied: 'Microphone permission denied',
  micDeniedDetail: 'Go to browser settings, allow microphone access for this site, then refresh the page.',
  speechUnsupported: 'Speech recognition is not supported in this browser. Use the text input below.',
  offline: 'No connection. Recording is being saved locally.',
  providerFailed: 'Speech service failed, using browser speech',
  noTtsVoice: 'No voice available for this language',

  confirmPrompt: 'Is this correct?',
  confirmed: 'Done',
  rejected: 'Cancelled',
  expired: 'Time expired',
  unclear: 'Did not understand. Please say yes or no.',
  whatWrong: 'What is incorrect?',

  home: 'Home',
  back: 'Back',
  help: 'Help',
  helpIntro: 'You can say:',

  newOrder: 'New order',
  payment: 'Payment',
  dateChange: 'Date change',
  history: 'History',
  verify: 'Verify',
  verifyValid: 'Record is intact — all hashes match',
  verifyInvalid: 'Record tampered — broken at version {version}',
  replay: 'Replay',

  statusPrivateNote: 'Your note only',
  statusShared: 'Sent, no reply yet',
  statusAcknowledged: 'Both agreed',
  statusDisputed: 'Dispute: two versions',
  statusNotDelivered: 'Not delivered',

  askCustomer: 'Which customer?',
  askAmount: 'How much?',
  askDelivery: 'When is delivery?',
  askWho: 'Send to whom?',
  whichCustomer: 'Which {name}?',

  sendPrompt: 'One tap to send via WhatsApp',
  linkCopied: 'Link copied',
  sendFailed: 'Failed to send',

  consentLine: 'Your voice is saved in this record',
  customerSummary: 'Your summary',
  customerApproved: 'You approved',
  customerRejected: 'You declined',

  promiseLedger: 'Promise Ledger',
  chainMind: 'ChainMind',
  futureSight: 'FutureSight',
  visualPromise: 'VisualPromise',
  disputeTwin: 'DisputeTwin',
  serviceDna: 'ServiceDNA',
  jobCard: 'Job Card',
  dailyHisaab: 'Daily Hisaab',
  stockParts: 'Stock & Parts',
  reminders: 'Reminders',
  quote: 'Quote',
  broadcast: 'Broadcast',

  riskLabel: 'Forecast',
  briefingTitle: 'Morning briefing',

  debugPanel: 'Debug Panel',

  cancel: 'Cancel',
  save: 'Save',
  send: 'Send',
  close: 'Close',
  loading: 'Loading...',
  error: 'Something went wrong',
  syncPending: 'Sync pending',
  connectionLost: 'No connection. Recording is being saved locally.',

  notUnderstood: "I didn't understand",
  suggestionsPrompt: "I didn't understand. What would you like to do?",
  navigatedBack: 'Went back',
  orderAdded: 'New order added',
  cancelled: 'Cancelled',
  errorOccurred: 'An error occurred',
  confirmYes: 'Yes (Confirm)',
  confirmNo: 'No (Cancel)',
  interimWait: 'One moment...',
  noVoiceNotice: 'No voice available for {lang} on this device',
  helpPrompt: 'You can say new order, payment, history, or open any module',
  aiModeOn: 'AI mode activated',
  classicModeOn: 'Classic mode activated',
  autoModeOn: 'Auto mode activated',
  aiSlowNotice: 'AI response slow, classic mode used',
  deviceVoiceCheck: 'Device Voice Check',
  testVoice: 'Test Voice',
  testPhrase: 'Hello, voice working',
};

const kn: I18nStrings = {
  /* unreviewed by native speaker */
  listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ',
  thinking: 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ',
  speaking: 'ಹೇಳುತ್ತಿದ್ದೇನೆ',
  idle: 'ಸಿದ್ಧ',
  sessionStarted: 'ಪ್ರಾರಂಭವಾಯಿತು',
  sessionStopped: 'ನಿಲ್ಲಿಸಲಾಗಿದೆ',
  silencePrompt: 'ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ',
  silenceTimeout: 'ಯಾವುದೇ ಇನ್‌ಪುಟ್ ಬಂದಿಲ್ಲ. ಮುಂದುವರಿಸಲು ಮಾತನಾಡಿ.',
  retryPrompt: 'ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ',
  micDenied: 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ',
  micDeniedDetail: 'ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನೀಡಿ, ನಂತರ ರಿಫ್ರೆಶ್ ಮಾಡಿ.',
  speechUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಬೆಂಬಲಿಸುವುದಿಲ್ಲ.',
  offline: 'ಸಂಪರ್ಕವಿಲ್ಲ, ರೆಕಾರ್ಡಿಂಗ್ ಉಳಿಸಲಾಗುತ್ತಿದೆ',
  providerFailed: 'ಧ್ವನಿ ಸೇವೆ ವಿಫಲವಾಗಿದೆ, ಬ್ರೌಸರ್ ಬಳಸಲಾಗುತ್ತಿದೆ',
  noTtsVoice: 'ಈ ಭಾಷೆಗೆ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ',

  confirmPrompt: 'ಸರಿ ಇದೆಯೇ?',
  confirmed: 'ಆಯಿತು',
  rejected: 'ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ',
  expired: 'ಸಮಯ ಮುಗಿದಿದೆ',
  unclear: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  whatWrong: 'ಏನು ತಪ್ಪಾಗಿದೆ?',

  home: 'ಮುಖಪುಟ',
  back: 'ಹಿಂದೆ',
  help: 'ಸಹಾಯ',
  helpIntro: 'ನೀವು ಹೀಗೆ ಹೇಳಬಹುದು:',

  newOrder: 'ಹೊಸ ಆದೇಶ',
  payment: 'ಪಾವತಿ',
  dateChange: 'ದಿನಾಂಕ ಬದಲಾವಣೆ',
  history: 'ಇತಿಹಾಸ',
  verify: 'ಪರಿಶೀಲಿಸಿ',
  verifyValid: 'ದಾಖಲೆ ಸರಿಯಾಗಿದೆ — ಎಲ್ಲಾ ಹ್ಯಾಶ್‌ಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತವೆ',
  verifyInvalid: 'ದಾಖಲೆಯಲ್ಲಿ ದೋಷವಿದೆ — ಆವೃತ್ತಿ {version} ನಲ್ಲಿ',
  replay: 'ಮರುಪ್ಲೇ',

  statusPrivateNote: 'ನಿಮ್ಮ ಟಿಪ್ಪಣಿ ಮಾತ್ರ',
  statusShared: 'ಕಳುಹಿಸಲಾಗಿದೆ, ಉತ್ತರವಿಲ್ಲ',
  statusAcknowledged: 'ಇಬ್ಬರೂ ಒಪ್ಪಿಕೊಂಡಿದ್ದಾರೆ',
  statusDisputed: 'ವಿವಾದ: ಎರಡು ಆವೃತ್ತಿಗಳು',
  statusNotDelivered: 'ತಲುಪಿಲ್ಲ',

  askCustomer: 'ಯಾವ ಗ್ರಾಹಕರು?',
  askAmount: 'ಎಷ್ಟು ಮೊತ್ತ?',
  askDelivery: 'ವಿತರಣೆ ಯಾವಾಗ?',
  askWho: 'ಯಾರಿಗೆ ಕಳುಹಿಸಬೇಕು?',
  whichCustomer: 'ಯಾವ {name}?',

  sendPrompt: 'WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಲು ಒಂದು ಟ್ಯಾಪ್ ಮಾಡಿ',
  linkCopied: 'ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ',
  sendFailed: 'ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ',

  consentLine: 'ನಿಮ್ಮ ಧ್ವನಿ ಈ ದಾಖಲೆಯಲ್ಲಿ ಉಳಿಸಲಾಗುತ್ತದೆ',
  customerSummary: 'ನಿಮ್ಮ ಸಾರಾಂಶ',
  customerApproved: 'ನೀವು ಅನುಮೋದಿಸಿದ್ದೀರಿ',
  customerRejected: 'ನೀವು ನಿರಾಕರಿಸಿದ್ದೀರಿ',

  promiseLedger: 'Promise Ledger',
  chainMind: 'ChainMind',
  futureSight: 'FutureSight',
  visualPromise: 'VisualPromise',
  disputeTwin: 'DisputeTwin',
  serviceDna: 'ServiceDNA',
  jobCard: 'Job Card',
  dailyHisaab: 'Daily Hisaab',
  stockParts: 'Stock & Parts',
  reminders: 'Reminders',
  quote: 'Quote',
  broadcast: 'Broadcast',

  riskLabel: 'ಅಂದಾಜು',
  briefingTitle: 'ಬೆಳಗಿನ ವಿವರಣೆ',

  debugPanel: 'ಡೀಬಗ್ ಪ್ಯಾನೆಲ್',

  cancel: 'ರದ್ದು',
  save: 'ಉಳಿಸಿ',
  send: 'ಕಳುಹಿಸಿ',
  close: 'ಮುಚ್ಚಿ',
  loading: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
  error: 'ದೋಷ ಸಂಭವಿಸಿದೆ',
  syncPending: 'ಸಿಂಕ್ ಬಾಕಿ ಇದೆ',
  connectionLost: 'ಸಂಪರ್ಕವಿಲ್ಲ, ರೆಕಾರ್ಡಿಂಗ್ ಉಳಿಸಲಾಗುತ್ತಿದೆ',

  notUnderstood: 'ಅರ್ಥವಾಗಲಿಲ್ಲ',
  suggestionsPrompt: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ನೀವು ಏನು ಹೇಳಲು ಬಯಸುತ್ತೀರಿ?',
  navigatedBack: 'ಹಿಂದೆ ಹೋಯಿತು',
  orderAdded: 'ಹೊಸ ಆದೇಶ ಸೇರಿಸಲಾಗಿದೆ',
  cancelled: 'ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ',
  errorOccurred: 'ದೋಷ ಸಂಭವಿಸಿದೆ',
  confirmYes: 'ಹೌದು (ದೃಢೀಕರಿಸಿ)',
  confirmNo: 'ಇಲ್ಲ (ರದ್ದು)',
  interimWait: 'ಒಂದು ಕ್ಷಣ...',
  noVoiceNotice: 'ಈ ಸಾಧನದಲ್ಲಿ {lang} ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ',
  helpPrompt: 'ನೀವು ಹೊಸ ಆದೇಶ, ಪಾವತಿ, ಇತಿಹಾಸ ಅಥವಾ ಯಾವುದೇ ಮಾಡ್ಯೂಲ್ ತೆರೆಯಲು ಹೇಳಬಹುದು',
  aiModeOn: 'ಎಐ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ',
  classicModeOn: 'ಕ್ಲಾಸಿಕ್ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ',
  autoModeOn: 'ಆಟೋ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ',
  aiSlowNotice: 'ಎಐ ಪ್ರತಿಕ್ರಿಯೆ ನಿಧಾನವಾಗಿದೆ, ಕ್ಲಾಸಿಕ್ ಮೋಡ್ ಬಳಸಲಾಗಿದೆ',
  deviceVoiceCheck: 'ಸಾಧನ ಧ್ವನಿ ಪರಿಶೀಲನೆ',
  testVoice: 'ಧ್ವನಿ ಪರೀಕ್ಷಿಸಿ',
  testPhrase: 'ನಮಸ್ಕಾರ, ಧ್ವನಿ ಕೆಲಸಮಾಡುತ್ತಿದೆ',
};

const mr: I18nStrings = {
  /* unreviewed by native speaker */
  listening: 'ऐकत आहे',
  thinking: 'विचार करत आहे',
  speaking: 'बोलत आहे',
  idle: 'तयार',
  sessionStarted: 'सुरू झाले',
  sessionStopped: 'थांबवले',
  silencePrompt: 'मी ऐकत आहे',
  silenceTimeout: 'कोणताही आवाज आला नाही. पुन्हा सुरू करण्यासाठी बोला.',
  retryPrompt: 'कृपया पुन्हा बोला',
  micDenied: 'मायक्रोफोन परवानगी नाकारली',
  micDeniedDetail: 'ब्राउझर सेटिंग्जमध्ये जाऊन मायक्रोफोन परवानगी द्या, नंतर पेज रिफ्रेश करा.',
  speechUnsupported: 'या ब्राउझरमध्ये आवाज ओळख कार्य करत नाही.',
  offline: 'कनेक्शन नाही, रेकॉर्डिंग जतन केले जात आहे',
  providerFailed: 'आवाज सेवा अयशस्वी, ब्राउझर वापरत आहे',
  noTtsVoice: 'या भाषेसाठी आवाज उपलब्ध नाही',

  confirmPrompt: 'बरोबर आहे का?',
  confirmed: 'झाले',
  rejected: 'रद्द केले',
  expired: 'वेळ संपली',
  unclear: 'समजले नाही. कृपया होय किंवा नाही बोला.',
  whatWrong: 'काय चुकले आहे?',

  home: 'मुख्यपृष्ठ',
  back: 'मागे',
  help: 'मदत',
  helpIntro: 'तुम्ही हे बोलू शकता:',

  newOrder: 'नवीन ऑर्डर',
  payment: 'पेमेंट',
  dateChange: 'तारीख बदल',
  history: 'इतिहास',
  verify: 'पडताळणी',
  verifyValid: 'नोंद बरोबर आहे — सर्व हॅश जुळत आहेत',
  verifyInvalid: 'नोंदीमध्ये त्रुटी आढळली — आवृत्ती {version} वर',
  replay: 'पुन्हा ऐका',

  statusPrivateNote: 'केवळ तुमची नोंद',
  statusShared: 'पाठवले, अद्याप उत्तर नाही',
  statusAcknowledged: 'दोघांनी मान्य केले',
  statusDisputed: 'विवाद: दोन आवृत्त्या',
  statusNotDelivered: 'पोहोचले नाही',

  askCustomer: 'कोणत्या ग्राहकाचे?',
  askAmount: 'किती रक्कम?',
  askDelivery: 'डिलिव्हरी कधी?',
  askWho: 'कोणाला पाठवू?',
  whichCustomer: 'कोणते {name}?',

  sendPrompt: 'व्हॉट्सॲपवर पाठवण्यासाठी एक टॅप करा',
  linkCopied: 'लिंक कॉपी झाली',
  sendFailed: 'पाठवण्यात त्रुटी आली',

  consentLine: 'तुमचा आवाज या रेकॉर्डमध्ये जतन केला जाईल',
  customerSummary: 'तुमचा सारांश',
  customerApproved: 'तुम्ही मंजूर केले',
  customerRejected: 'तुम्ही नकार दिला',

  promiseLedger: 'Promise Ledger',
  chainMind: 'ChainMind',
  futureSight: 'FutureSight',
  visualPromise: 'VisualPromise',
  disputeTwin: 'DisputeTwin',
  serviceDna: 'ServiceDNA',
  jobCard: 'Job Card',
  dailyHisaab: 'Daily Hisaab',
  stockParts: 'Stock & Parts',
  reminders: 'Reminders',
  quote: 'Quote',
  broadcast: 'Broadcast',

  riskLabel: 'अंदाज',
  briefingTitle: 'सकाळची माहिती',

  debugPanel: 'डीबग पॅनेल',

  cancel: 'रद्द करा',
  save: 'जतन करा',
  send: 'पाठवा',
  close: 'बंद करा',
  loading: 'लोड होत आहे...',
  error: 'काहीतरी चूक झाली',
  syncPending: 'सिंक प्रलंबित',
  connectionLost: 'कनेक्शन नाही, रेकॉर्डिंग जतन केले जात आहे',

  notUnderstood: 'समजले नाही',
  suggestionsPrompt: 'समजले नाही. आपल्याला काय बोलायचे आहे?',
  navigatedBack: 'मागे गेले',
  orderAdded: 'नवीन ऑर्डर जोडली गेली',
  cancelled: 'रद्द केले',
  errorOccurred: 'त्रुटी आढळली',
  confirmYes: 'होय (निश्चित करा)',
  confirmNo: 'नाही (रद्द)',
  interimWait: 'एक सेकंद...',
  noVoiceNotice: 'या डिव्हाइसवर {lang} आवाज उपलब्ध नाही',
  helpPrompt: 'तुम्ही नवीन ऑर्डर, पेमेंट, इतिहास किंवा कोणतेही मॉड्यूल उघडण्यासाठी सांगू शकता',
  aiModeOn: 'एआय मोड सुरू केला',
  classicModeOn: 'क्लासिक मोड सुरू केला',
  autoModeOn: 'ऑटो मोड सुरू केला',
  aiSlowNotice: 'एआय प्रतिसाद सावकाश आहे, क्लासिक मोड वापरला गेला',
  deviceVoiceCheck: 'डिव्हाइस आवाज पडताळणी',
  testVoice: 'आवाज तपासा',
  testPhrase: 'नमस्कार, आवाज चालू आहे',
};

const strings: Record<Language, I18nStrings> = {
  'hi-IN': hi,
  'en-IN': en,
  'kn-IN': kn,
  'mr-IN': mr,
};

export function t(lang: Language): I18nStrings {
  return strings[lang] ?? strings['hi-IN'];
}

export function tKey(lang: Language, key: keyof I18nStrings, vars?: Record<string, string>): string {
  let str = t(lang)[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(`{${k}}`, v);
    }
  }
  return str;
}

export { strings };

// ── Guest page (Apni Bhasha): hi + en only ──────────────────────────────────
export interface GuestStrings {
  title: string;
  linkNotFound: string;
  linkExpired: string;
  linkLoadFailed: string;
  askOwner: string;
  retry: string;
  item: string;
  total: string;
  advance: string;
  balance: string;
  deliveryDate: string;
  voiceStart: string;
  speakingSummary: string;
  listening: string;
  sayYesNo: string;
  submitting: string;
  yesBtn: string;
  noBtn: string;
  prevAnswer: string;
  changeAnswer: string;
  consent: string;
  micDenied: string;
  saveFailed: string;
  saveFailedRetry: string;
  thanksYes: string;
  thanksNo: string;
  doneYes: string;
  doneNo: string;
  statusBoth: string;
  statusDispute: string;
  noAudioSaved: string;
  auditHash: string;
  /** the red-dot line while the customer's voice is recorded */
  recording: string;
  /** no speech recognition in this browser: say it aloud, then tap (the voice is still recorded) */
  sayThenTap: string;
  orTap: string;
  /** after the answer: the clip went with it */
  voiceSaved: string;
  loading: string;
  noVoiceForLang: string;
  translationUnavailable: string;
  automaticTranslation: string;
}

const guestHi: GuestStrings = {
  title: 'ग्राहक लिंक',
  linkNotFound: 'लिंक नहीं मिला',
  linkExpired: 'लिंक पुराना हो गया',
  linkLoadFailed: 'लिंक लोड नहीं हुआ',
  askOwner: 'मालिक से नया लिंक मांगिए।',
  retry: 'फिर कोशिश करें',
  item: 'वस्तु:',
  total: 'कुल रकम (Total):',
  advance: 'एडवांस जमा:',
  balance: 'बाकी (Balance):',
  deliveryDate: 'डिलीवरी / देय तारीख:',
  voiceStart: 'आवाज़ से सुनें और जवाब दें',
  speakingSummary: 'सारांश बोल रहे हैं... कृपया सुनें।',
  listening: 'आपकी आवाज़ सुन रहे हैं...',
  sayYesNo: 'बोलिए: "हाँ" (सही है) या "नहीं" (गलत है)',
  submitting: 'जवाब दर्ज हो रहा है...',
  yesBtn: 'हाँ, सही है',
  noBtn: 'नहीं, गलत है',
  prevAnswer: 'आपका पिछला जवाब:',
  changeAnswer: 'बदलना हो तो dubara चुन सकते हैं',
  consent: 'आपका जवाब, और बोलकर दें तो आपकी आवाज़ भी, समय के साथ इस ऑर्डर के रिकॉर्ड में रखी जाती है।',
  micDenied: 'माइक्रोफ़ोन की अनुमति नहीं मिली। आप नीचे दिए गए बटन से सीधा जवाब दे सकते हैं।',
  saveFailed: 'जवाब सेव नहीं हो पाया',
  saveFailedRetry: 'फिर कोशिश करें',
  thanksYes: 'धन्यवाद! आपकी पुष्टि रिकॉर्ड में दर्ज हो गई है।',
  thanksNo: 'धन्यवाद! आपका आपत्तिजनक विवरण नोट कर लिया गया है।',
  doneYes: 'पुष्टि दर्ज हो गई',
  doneNo: 'आपत्तिजनक विवरण नोट कर लिया गया',
  statusBoth: 'स्थिति: दोनों ने माना (ग्राहक ने माना)',
  statusDispute: 'स्थिति: विवाद (ग्राहक ने मना किया)',
  noAudioSaved: 'आवाज़ सेव नहीं हुई (बिना audio clip के जवाब सेव हुआ)',
  auditHash: 'ऑडिट हैश:',
  recording: 'आवाज़ रिकॉर्ड हो रही है',
  sayThenTap: 'अपना जवाब बोलिए, फिर नीचे "हाँ" या "नहीं" दबाइए। आपकी आवाज़ रिकॉर्ड हो रही है।',
  orTap: 'या नीचे बटन दबाइए।',
  voiceSaved: 'आपकी आवाज़ इस जवाब के साथ सेव हो गई।',
  loading: 'ऑर्डर का विवरण लोड हो रहा है...',
  noVoiceForLang: 'इस डिवाइस पर {lang} आवाज़ नहीं है — निचे टेक्स्ट पढ़ें',
  translationUnavailable: 'अनुवाद उपलब्ध नहीं',
  automaticTranslation: 'अनुवाद (automatic)',
};

const guestEn: GuestStrings = {
  title: 'Customer Link',
  linkNotFound: 'Link not found',
  linkExpired: 'This link has expired',
  linkLoadFailed: 'Link failed to load',
  askOwner: 'Please ask the owner for a new link.',
  retry: 'Try again',
  item: 'Item:',
  total: 'Total:',
  advance: 'Advance paid:',
  balance: 'Balance:',
  deliveryDate: 'Delivery / due date:',
  voiceStart: 'Listen and reply by voice',
  speakingSummary: 'Reading the summary... please listen.',
  listening: 'Listening to you...',
  sayYesNo: 'Say: "yes" (correct) or "no" (wrong)',
  submitting: 'Saving your reply...',
  yesBtn: 'Yes, that is correct',
  noBtn: 'No, that is wrong',
  prevAnswer: 'Your previous reply:',
  changeAnswer: 'You can choose again to change it',
  consent: "Your answer, and your voice if you reply by voice, is kept with the time in this order's record.",
  micDenied: 'Microphone permission was not granted. You can reply using the buttons below.',
  saveFailed: 'Could not save your reply',
  saveFailedRetry: 'Try again',
  thanksYes: 'Thank you! Your confirmation was recorded.',
  thanksNo: 'Thank you! Your objection was noted.',
  doneYes: 'Confirmation recorded',
  doneNo: 'Objection noted',
  statusBoth: 'Status: both parties agree (customer confirmed)',
  statusDispute: 'Status: dispute (customer objected)',
  noAudioSaved: 'Voice was not saved (reply saved without audio clip)',
  auditHash: 'Audit hash:',
  recording: 'Recording your voice',
  sayThenTap: 'Say your answer aloud, then tap "Yes" or "No" below. Your voice is being recorded.',
  orTap: 'Or tap a button below.',
  voiceSaved: 'Your voice was saved with this answer.',
  loading: 'Loading order details...',
  noVoiceForLang: 'No {lang} voice on this device — please read the text below',
  translationUnavailable: 'Translation not available',
  automaticTranslation: 'Translation (automatic)',
};

const guestStrings: Record<'hi' | 'en', GuestStrings> = { hi: guestHi, en: guestEn };

export function guestT(lang: string | null | undefined): GuestStrings {
  return lang && lang.toLowerCase().startsWith('en') ? guestEn : guestHi;
}

// ─────────────────────────────────────────────────────────────
// Voice acknowledgments — spoken BEFORE an action runs.
// Fixed templates (never LLM text). Max 5 words. Banned words: proof,
// legally binding, guaranteed, will. kn/mr lines are unreviewed by
// native speakers (see VOICE_ACK_UNREVIEWED).
// ─────────────────────────────────────────────────────────────
export type VoiceAckKey =
  | 'open' | 'back' | 'home' | 'scrollDown' | 'scrollUp' | 'scrollTop'
  | 'filter' | 'search' | 'openOrder' | 'press' | 'readOut' | 'checking'
  | 'draftReady' | 'waitHaan' | 'notUnderstood' | 'notUnderstoodHint'
  | 'brainFallback' | 'stopped' | 'stepsSkipped' | 'noHistory' | 'notFound'
  | 'riskCount' | 'toCollect' | 'whichOne' | 'askName'
  | 'langSwitched' | 'trySay' | 'orWord' | 'visualShown' | 'visualEmpty' | 'searchFound' | 'searchNone' | 'resolvedTo' | 'memoryShown' | 'memoryNone' | 'memoryEmpty' | 'waTapOnce' | 'savedDone';

export type VoiceAckLang = 'hi' | 'en' | 'kn' | 'mr';

export const VOICE_ACK_UNREVIEWED: VoiceAckLang[] = ['kn', 'mr'];

const VOICE_ACK: Record<VoiceAckLang, Record<VoiceAckKey, string>> = {
  hi: {
    open: '{name} khol raha hoon',
    back: 'Peeche ja raha hoon',
    home: 'Home khol raha hoon',
    scrollDown: 'Neeche kar raha hoon',
    scrollUp: 'Upar kar raha hoon',
    scrollTop: 'Sabse upar',
    filter: 'Filter laga raha hoon',
    search: '{name} dhoondh raha hoon',
    openOrder: '{name} ka order',
    press: '{name}',
    readOut: 'Padh raha hoon',
    checking: 'Dekh raha hoon',
    draftReady: 'Draft taiyaar, haan bolein',
    waitHaan: 'Haan bolein to save',
    notUnderstood: 'Samajh nahi aaya, dobara bolein',
    notUnderstoodHint: 'Jaise: Promise Ledger kholo',
    brainFallback: 'Gemini nahi chala, Classic chalu',
    stopped: 'Ruk gaya',
    stepsSkipped: 'Baaki kaam haan ke baad',
    noHistory: 'Peeche kuch nahi',
    notFound: '{name} nahi mila',
    riskCount: '{n} order risk mein (anumaan)',
    visualShown: '{name}: {n} cheezein screen par',
    visualEmpty: '{name}: abhi kuch nahi',
    searchFound: '{n} mile: {name}',
    searchNone: 'Aisa koi order nahi mila',
    resolvedTo: '{name}',
    memoryShown: '{n} baatein yaad hain',
    memoryNone: 'Iska kuch yaad nahi',
    memoryEmpty: 'Kya yaad rakhoon?',
    waTapOnce: 'WhatsApp taiyaar, ek tap karein',
    savedDone: 'Save ho gaya',
    toCollect: 'Kul {n} rupaye baaki',
    whichOne: 'Kaun sa {name}?',
    askName: 'Grahak ka naam boliye.',
    langSwitched: 'Ab Hindi mein baat',
    trySay: 'Jaise: {name}',
    orWord: 'ya',
  },
  en: {
    open: 'Opening {name}',
    back: 'Going back',
    home: 'Going home',
    scrollDown: 'Scrolling down',
    scrollUp: 'Scrolling up',
    scrollTop: 'Back to top',
    filter: 'Applying filter',
    search: 'Searching {name}',
    openOrder: "{name}'s order",
    press: '{name}',
    readOut: 'Reading it out',
    checking: 'Checking',
    draftReady: 'Draft ready, say haan',
    waitHaan: 'Say haan to save',
    notUnderstood: "Didn't get that, again please",
    notUnderstoodHint: 'Try: open Promise Ledger',
    brainFallback: 'Gemini failed, using Classic',
    stopped: 'Stopped',
    stepsSkipped: 'Rest after your haan',
    noHistory: 'Nothing to go back to',
    notFound: '{name} not found',
    riskCount: '{n} orders may slip',
    visualShown: '{name}: {n} items on screen',
    visualEmpty: '{name}: nothing yet',
    searchFound: 'Found {n}: {name}',
    searchNone: 'No matching order found',
    resolvedTo: '{name}',
    memoryShown: '{n} things remembered',
    memoryNone: 'Nothing remembered about that',
    memoryEmpty: 'What should I remember?',
    waTapOnce: 'WhatsApp ready, tap once',
    savedDone: 'Saved',
    toCollect: '{n} rupees to collect',
    whichOne: 'Which {name}?',
    askName: 'Please say the customer name.',
    langSwitched: 'Now in English',
    trySay: 'Try: {name}',
    orWord: 'or',
  },
  kn: {
    open: '{name} ತೆರೆಯುತ್ತಿದ್ದೇನೆ',
    back: 'ಹಿಂದೆ ಹೋಗುತ್ತಿದ್ದೇನೆ',
    home: 'ಹೋಮ್ ತೆರೆಯುತ್ತಿದ್ದೇನೆ',
    scrollDown: 'ಕೆಳಗೆ',
    scrollUp: 'ಮೇಲೆ',
    scrollTop: 'ಮೇಲ್ಭಾಗಕ್ಕೆ',
    filter: 'ಫಿಲ್ಟರ್ ಹಾಕುತ್ತಿದ್ದೇನೆ',
    search: '{name} ಹುಡುಕುತ್ತಿದ್ದೇನೆ',
    openOrder: '{name} ಆರ್ಡರ್',
    press: '{name}',
    readOut: 'ಓದುತ್ತಿದ್ದೇನೆ',
    checking: 'ನೋಡುತ್ತಿದ್ದೇನೆ',
    draftReady: 'ಡ್ರಾಫ್ಟ್ ಸಿದ್ಧ, ಹೌದು ಹೇಳಿ',
    waitHaan: 'ಉಳಿಸಲು ಹೌದು ಹೇಳಿ',
    notUnderstood: 'ಅರ್ಥವಾಗಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ',
    notUnderstoodHint: 'ಉದಾ: Promise Ledger ತೆರೆಯಿರಿ',
    brainFallback: 'Gemini ಆಗಲಿಲ್ಲ, Classic',
    stopped: 'ನಿಲ್ಲಿಸಿದೆ',
    stepsSkipped: 'ಉಳಿದದ್ದು ಹೌದು ನಂತರ',
    noHistory: 'ಹಿಂದೆ ಏನೂ ಇಲ್ಲ',
    notFound: '{name} ಸಿಗಲಿಲ್ಲ',
    riskCount: '{n} ಆರ್ಡರ್ ಅಪಾಯದಲ್ಲಿ (ಅಂದಾಜು)',
    visualShown: '{name}: {n} ಐಟಂ ಪರದೆಯ ಮೇಲೆ',
    visualEmpty: '{name}: ಇನ್ನೂ ಏನೂ ಇಲ್ಲ',
    searchFound: '{n} ಸಿಕ್ಕಿತು: {name}',
    searchNone: 'ಅಂತಹ ಆರ್ಡರ್ ಸಿಗಲಿಲ್ಲ',
    resolvedTo: '{name}',
    memoryShown: '{n} ವಿಷಯಗಳು ನೆನಪಿನಲ್ಲಿವೆ',
    memoryNone: 'ಅದರ ಬಗ್ಗೆ ಏನೂ ನೆನಪಿಲ್ಲ',
    memoryEmpty: 'ಏನು ನೆನಪಿಡಲಿ?',
    waTapOnce: 'WhatsApp ಸಿದ್ಧ, ಒಮ್ಮೆ ಒತ್ತಿ',
    savedDone: 'ಉಳಿಸಲಾಗಿದೆ',
    toCollect: 'ಒಟ್ಟು {n} ರೂಪಾಯಿ ಬಾಕಿ',
    whichOne: 'ಯಾವ {name}?',
    askName: 'ಗ್ರಾಹಕರ ಹೆಸರು ಹೇಳಿ.',
    langSwitched: 'ಈಗ ಕನ್ನಡದಲ್ಲಿ',
    trySay: 'ಹೀಗೆ ಹೇಳಿ: {name}',
    orWord: 'ಅಥವಾ',
  },
  mr: {
    open: '{name} उघडत आहे',
    back: 'मागे जात आहे',
    home: 'होम उघडत आहे',
    scrollDown: 'खाली करत आहे',
    scrollUp: 'वर करत आहे',
    scrollTop: 'सर्वात वर',
    filter: 'फिल्टर लावत आहे',
    search: '{name} शोधत आहे',
    openOrder: '{name} ची ऑर्डर',
    press: '{name}',
    readOut: 'वाचत आहे',
    checking: 'पाहत आहे',
    draftReady: 'ड्राफ्ट तयार, हो म्हणा',
    waitHaan: 'सेव्हसाठी हो म्हणा',
    notUnderstood: 'समजले नाही, पुन्हा बोला',
    notUnderstoodHint: 'उदा: Promise Ledger उघडा',
    brainFallback: 'Gemini चालले नाही, Classic',
    stopped: 'थांबवले',
    stepsSkipped: 'बाकी काम हो नंतर',
    noHistory: 'मागे काही नाही',
    notFound: '{name} सापडले नाही',
    riskCount: '{n} ऑर्डर धोक्यात (अंदाज)',
    visualShown: '{name}: {n} गोष्टी स्क्रीनवर',
    visualEmpty: '{name}: अजून काही नाही',
    searchFound: '{n} सापडले: {name}',
    searchNone: 'असा ऑर्डर सापडला नाही',
    resolvedTo: '{name}',
    memoryShown: '{n} गोष्टी लक्षात आहेत',
    memoryNone: 'याबद्दल काही लक्षात नाही',
    memoryEmpty: 'काय लक्षात ठेवू?',
    waTapOnce: 'WhatsApp तयार, एकदा दाबा',
    savedDone: 'जतन झाले',
    toCollect: 'एकूण {n} रुपये बाकी',
    whichOne: 'कोणता {name}?',
    askName: 'ग्राहकाचे नाव सांगा.',
    langSwitched: 'आता मराठीत',
    trySay: 'असे बोला: {name}',
    orWord: 'किंवा',
  },
};

export function voiceAckLang(lang: string | null | undefined): VoiceAckLang {
  const l = (lang || 'hi').toLowerCase();
  if (l.startsWith('en')) return 'en';
  if (l.startsWith('kn')) return 'kn';
  if (l.startsWith('mr')) return 'mr';
  return 'hi';
}

/** Spoken acknowledgment from a fixed template. */
export function voiceAck(lang: string | null | undefined, key: VoiceAckKey, vars: { name?: string; n?: number | string } = {}): string {
  const tpl = VOICE_ACK[voiceAckLang(lang)][key] || VOICE_ACK.hi[key];
  const n = typeof vars.n === 'number' ? vars.n.toLocaleString('en-IN') : (vars.n ?? '');
  return tpl.replace('{name}', vars.name || '').replace('{n}', String(n)).replace(/\s+/g, ' ').trim();
}

export function allVoiceAckTemplates(): Array<{ lang: VoiceAckLang; key: VoiceAckKey; text: string }> {
  const out: Array<{ lang: VoiceAckLang; key: VoiceAckKey; text: string }> = [];
  for (const lang of Object.keys(VOICE_ACK) as VoiceAckLang[]) {
    for (const key of Object.keys(VOICE_ACK[lang]) as VoiceAckKey[]) {
      out.push({ lang, key, text: VOICE_ACK[lang][key] });
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Brain / Gemini UI labels (new strings live here, not in components).
// kn/mr unreviewed by native speakers.
// ─────────────────────────────────────────────────────────────
export type BrainUiKey =
  | 'modeGemini' | 'modeClassic' | 'modeAuto' | 'modeAi'
  | 'modeHelp' | 'fallbackTitle' | 'notUnderstoodTitle' | 'geminiModeOn' | 'geminiKeyMissing'
  | 'stepsTitle' | 'stepSkipped';

const BRAIN_UI: Record<VoiceAckLang, Record<BrainUiKey, string>> = {
  hi: {
    modeGemini: 'Gemini (AI voice brain)',
    modeClassic: 'Classic (fixed rules, bina network)',
    modeAuto: 'Auto (Gemini pehle, phir Classic)',
    modeAi: 'AI (koi bhi configured provider)',
    modeHelp: 'Bolo: "Gemini mode karo", "Classic mode karo" ya "Auto mode karo". Gemini sirf tool chunta hai; save hamesha aapke "haan" se hota hai.',
    fallbackTitle: 'Classic par chal raha hai',
    notUnderstoodTitle: 'Samajh nahi aaya',
    geminiModeOn: 'Gemini mode chalu',
    geminiKeyMissing: 'Gemini key server par nahi hai',
    stepsTitle: 'Kadam',
    stepSkipped: 'haan ke baad',
  },
  en: {
    modeGemini: 'Gemini (AI voice brain)',
    modeClassic: 'Classic (fixed rules, no network)',
    modeAuto: 'Auto (Gemini first, then Classic)',
    modeAi: 'AI (any configured provider)',
    modeHelp: 'Say "switch to Gemini mode", "switch to Classic mode" or "switch to Auto mode". Gemini only picks tools; saving always needs your yes.',
    fallbackTitle: 'Running on Classic',
    notUnderstoodTitle: "Didn't understand",
    geminiModeOn: 'Gemini mode on',
    geminiKeyMissing: 'Gemini key not set on server',
    stepsTitle: 'Steps',
    stepSkipped: 'after haan',
  },
  kn: {
    modeGemini: 'Gemini (AI ಧ್ವನಿ)',
    modeClassic: 'Classic (ನಿಯಮ, ನೆಟ್‌ವರ್ಕ್ ಇಲ್ಲದೆ)',
    modeAuto: 'Auto (ಮೊದಲು Gemini, ನಂತರ Classic)',
    modeAi: 'AI (ಯಾವುದೇ provider)',
    modeHelp: '"Gemini mode karo", "Classic mode karo" ಅಥವಾ "Auto mode karo" ಹೇಳಿ. ಉಳಿಸಲು ನಿಮ್ಮ "ಹೌದು" ಬೇಕು.',
    fallbackTitle: 'Classic ನಲ್ಲಿ ನಡೆಯುತ್ತಿದೆ',
    notUnderstoodTitle: 'ಅರ್ಥವಾಗಲಿಲ್ಲ',
    geminiModeOn: 'Gemini mode ಆನ್',
    geminiKeyMissing: 'Gemini key ಇಲ್ಲ',
    stepsTitle: 'ಹಂತಗಳು',
    stepSkipped: 'ಹೌದು ನಂತರ',
  },
  mr: {
    modeGemini: 'Gemini (AI आवाज)',
    modeClassic: 'Classic (नियम, नेटवर्कशिवाय)',
    modeAuto: 'Auto (आधी Gemini, मग Classic)',
    modeAi: 'AI (कोणताही provider)',
    modeHelp: '"Gemini mode karo", "Classic mode karo" किंवा "Auto mode karo" म्हणा. सेव्हसाठी तुमचे "हो" लागते.',
    fallbackTitle: 'Classic वर चालू आहे',
    notUnderstoodTitle: 'समजले नाही',
    geminiModeOn: 'Gemini mode चालू',
    geminiKeyMissing: 'Gemini key सर्व्हरवर नाही',
    stepsTitle: 'टप्पे',
    stepSkipped: 'हो नंतर',
  },
};

export function brainUi(lang: string | null | undefined, key: BrainUiKey): string {
  return BRAIN_UI[voiceAckLang(lang)][key] || BRAIN_UI.hi[key];
}
// ─────────────────────────────────────────────────────────────
// "Read this out" templates. Values always come from the database.
// Wording rule: forecasts say "anumaan"/"may". kn/mr unreviewed.
// ─────────────────────────────────────────────────────────────
export type ReadOutKind = 'order' | 'home' | 'screen';

const READ_OUT: Record<VoiceAckLang, Record<ReadOutKind, string>> = {
  hi: {
    order: '{name}. Total {total}. Advance {advance}. Baaqi {balance}.',
    home: '{open} khule order. {collect} rupaye baaqi. {risk} order risk mein, anumaan.',
    screen: 'Yeh {name} hai.',
  },
  en: {
    order: '{name}. Total {total}. Advance {advance}. Balance {balance}.',
    home: '{open} open orders. {collect} rupees to collect. {risk} orders may slip.',
    screen: 'This is {name}.',
  },
  kn: {
    order: '{name}. ಒಟ್ಟು {total}. ಮುಂಗಡ {advance}. ಬಾಕಿ {balance}.',
    home: '{open} ಆರ್ಡರ್. {collect} ರೂಪಾಯಿ ಬಾಕಿ. {risk} ಅಪಾಯದಲ್ಲಿ (ಅಂದಾಜು).',
    screen: 'ಇದು {name}.',
  },
  mr: {
    order: '{name}. एकूण {total}. आगाऊ {advance}. बाकी {balance}.',
    home: '{open} ऑर्डर उघड्या. {collect} रुपये बाकी. {risk} धोक्यात (अंदाज).',
    screen: 'हे {name} आहे.',
  },
};

export function readOutText(lang: string | null | undefined, kind: ReadOutKind, vars: Record<string, string | number>): string {
  let s = READ_OUT[voiceAckLang(lang)][kind] || READ_OUT.hi[kind];
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s.replace(/\{[a-z]+\}/g, '').replace(/\s+/g, ' ').trim();
}
// ─────────────────────────────────────────────────────────────
// Module links: buttons that open the order a module item belongs to.
// kn/mr unreviewed by native speakers.
// ─────────────────────────────────────────────────────────────
export type LinkUiKey = 'openOrder' | 'affects' | 'notLinked' | 'customerLink' | 'ownerVersion' | 'customerVersion' | 'orderOf';

const LINK_UI: Record<VoiceAckLang, Record<LinkUiKey, string>> = {
  hi: {
    openOrder: 'Order kholo',
    affects: 'Kis order par asar',
    notLinked: 'Kisi order se juda nahi',
    customerLink: 'Grahak ka link dekhein',
    ownerVersion: 'Aapki baat',
    customerVersion: 'Grahak ki baat',
    orderOf: 'Order',
  },
  en: {
    openOrder: 'Open order',
    affects: 'Affects orders',
    notLinked: 'Not linked to an order',
    customerLink: 'See customer link',
    ownerVersion: 'Your version',
    customerVersion: "Customer's version",
    orderOf: 'Order',
  },
  kn: {
    openOrder: 'ಆರ್ಡರ್ ತೆರೆಯಿರಿ',
    affects: 'ಯಾವ ಆರ್ಡರ್‌ಗಳ ಮೇಲೆ ಪರಿಣಾಮ',
    notLinked: 'ಯಾವ ಆರ್ಡರ್‌ಗೂ ಸೇರಿಲ್ಲ',
    customerLink: 'ಗ್ರಾಹಕರ ಲಿಂಕ್ ನೋಡಿ',
    ownerVersion: 'ನಿಮ್ಮ ಮಾತು',
    customerVersion: 'ಗ್ರಾಹಕರ ಮಾತು',
    orderOf: 'ಆರ್ಡರ್',
  },
  mr: {
    openOrder: 'ऑर्डर उघडा',
    affects: 'कोणत्या ऑर्डरवर परिणाम',
    notLinked: 'कोणत्याही ऑर्डरशी जोडलेले नाही',
    customerLink: 'ग्राहकाची लिंक पहा',
    ownerVersion: 'तुमचे म्हणणे',
    customerVersion: 'ग्राहकाचे म्हणणे',
    orderOf: 'ऑर्डर',
  },
};

export function linkUi(lang: string | null | undefined, key: LinkUiKey): string {
  return LINK_UI[voiceAckLang(lang)][key] || LINK_UI.hi[key];
}

// ─────────────────────────────────────────────────────────────
// The one status line at the bottom of an order card (client/modules/CommitmentDetail.tsx). Hindi in Devanagari.
// kn/mr are machine-written and unreviewed (VOICE_ACK_UNREVIEWED).
export type OrderStatusKey = 'waiting' | 'confirmed' | 'disputed' | 'notSent';
const ORDER_STATUS_UI: Record<VoiceAckLang, Record<OrderStatusKey, string>> = {
  hi: { waiting: 'ग्राहक के जवाब का इंतज़ार', confirmed: 'ग्राहक ने मान लिया', disputed: 'ग्राहक ने आपत्ति की', notSent: 'अभी ग्राहक को नहीं भेजा' },
  en: { waiting: 'Waiting for customer reply', confirmed: 'Customer confirmed', disputed: 'Customer disagreed', notSent: 'Not sent to the customer yet' },
  kn: { waiting: 'ಗ್ರಾಹಕರ ಉತ್ತರಕ್ಕೆ ಕಾಯುತ್ತಿದೆ', confirmed: 'ಗ್ರಾಹಕರು ಒಪ್ಪಿದರು', disputed: 'ಗ್ರಾಹಕರು ಆಕ್ಷೇಪಿಸಿದರು', notSent: 'ಇನ್ನೂ ಗ್ರಾಹಕರಿಗೆ ಕಳುಹಿಸಿಲ್ಲ' },
  mr: { waiting: 'ग्राहकाच्या उत्तराची वाट', confirmed: 'ग्राहकाने मान्य केले', disputed: 'ग्राहकाने आक्षेप घेतला', notSent: 'अजून ग्राहकाला पाठवले नाही' },
};
export function orderStatusUi(lang: string | null | undefined, key: OrderStatusKey): string {
  return ORDER_STATUS_UI[voiceAckLang(lang)][key] || ORDER_STATUS_UI.hi[key];
}
export function allOrderStatusUi(): Array<{ lang: VoiceAckLang; key: OrderStatusKey; text: string }> {
  return (Object.keys(ORDER_STATUS_UI) as VoiceAckLang[]).flatMap((lang) => (Object.keys(ORDER_STATUS_UI[lang]) as OrderStatusKey[]).map((key) => ({ lang, key, text: ORDER_STATUS_UI[lang][key] })));
}

// ─────────────────────────────────────────────────────────────
// Memory chip and rows on /command (client/ui/MemoryCard.tsx). Hindi is Devanagari here (no Roman Hindi).
// {n} is filled by code. kn/mr are machine-written and unreviewed (VOICE_ACK_UNREVIEWED).
export type MemoryUiKey = 'title' | 'suggestOnly' | 'habit' | 'usual' | 'nickname' | 'likes' | 'note' | 'learned' | 'told' | 'forget' | 'empty' | 'errAsk' | 'errServer' | 'show' | 'hide' | 'regular' | 'paysAdvance';

const MEMORY_UI: Record<VoiceAckLang, Record<MemoryUiKey, string>> = {
  hi: {
    title: 'याद',
    suggestOnly: 'सिर्फ़ सुझाव',
    habit: 'आदत',
    usual: 'अक्सर',
    nickname: 'दूसरा नाम',
    likes: 'पसंद',
    note: 'नोट',
    learned: 'सीखा ×{n}',
    told: 'बताया',
    forget: 'भूल जाओ',
    empty: 'अभी कुछ याद नहीं। बोलिए "याद रखो ..."',
    errAsk: 'भूलने का सवाल नहीं बना।',
    errServer: 'सर्वर नहीं मिला। फिर कोशिश करें।',
    show: 'याद दिखाओ',
    hide: 'याद छुपाओ',
    regular: 'नियमित ग्राहक',
    paysAdvance: 'अक्सर एडवांस देते हैं',
  },
  en: {
    title: 'Memory',
    suggestOnly: 'suggestions only',
    habit: 'Habit',
    usual: 'Usual',
    nickname: 'Nickname',
    likes: 'Likes',
    note: 'Note',
    learned: 'learned ×{n}',
    told: 'told',
    forget: 'Forget',
    empty: 'Nothing remembered yet. Say "remember that ..."',
    errAsk: 'Could not ask to forget.',
    errServer: 'Server not reachable. Try again.',
    show: 'Show memory',
    hide: 'Hide memory',
    regular: 'regular customer',
    paysAdvance: 'usually pays an advance',
  },
  kn: {
    title: 'ನೆನಪು',
    suggestOnly: 'ಸಲಹೆ ಮಾತ್ರ',
    habit: 'ಅಭ್ಯಾಸ',
    usual: 'ಯಾವಾಗಲೂ',
    nickname: 'ಇನ್ನೊಂದು ಹೆಸರು',
    likes: 'ಇಷ್ಟ',
    note: 'ಟಿಪ್ಪಣಿ',
    learned: 'ಕಲಿತದ್ದು ×{n}',
    told: 'ಹೇಳಿದ್ದು',
    forget: 'ಮರೆತುಬಿಡಿ',
    empty: 'ಇನ್ನೂ ಏನೂ ನೆನಪಿಲ್ಲ. "ನೆನಪಿಡು ..." ಎಂದು ಹೇಳಿ',
    errAsk: 'ಮರೆಯುವ ಪ್ರಶ್ನೆ ಆಗಲಿಲ್ಲ.',
    errServer: 'ಸರ್ವರ್ ಸಿಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    show: 'ನೆನಪು ತೋರಿಸಿ',
    hide: 'ನೆನಪು ಮುಚ್ಚಿ',
    regular: 'ನಿಯಮಿತ ಗ್ರಾಹಕ',
    paysAdvance: 'ಸಾಮಾನ್ಯವಾಗಿ ಮುಂಗಡ ಕೊಡುತ್ತಾರೆ',
  },
  mr: {
    title: 'आठवण',
    suggestOnly: 'फक्त सूचना',
    habit: 'सवय',
    usual: 'नेहमीचे',
    nickname: 'दुसरे नाव',
    likes: 'आवड',
    note: 'नोंद',
    learned: 'शिकले ×{n}',
    told: 'सांगितले',
    forget: 'विसरा',
    empty: 'अजून काही आठवण नाही. "लक्षात ठेव ..." म्हणा',
    errAsk: 'विसरण्याचा प्रश्न तयार झाला नाही.',
    errServer: 'सर्व्हर मिळाला नाही. पुन्हा प्रयत्न करा.',
    show: 'आठवण दाखवा',
    hide: 'आठवण लपवा',
    regular: 'नियमित ग्राहक',
    paysAdvance: 'सहसा आगाऊ रक्कम देतात',
  },
};

export function memoryUi(lang: string | null | undefined, key: MemoryUiKey, vars: { n?: number | string } = {}): string {
  const s = MEMORY_UI[voiceAckLang(lang)][key] || MEMORY_UI.hi[key];
  return s.replace('{n}', String(vars.n ?? ''));
}

export function allMemoryUi(): Array<{ lang: VoiceAckLang; key: MemoryUiKey; text: string }> {
  return (Object.keys(MEMORY_UI) as VoiceAckLang[]).flatMap((lang) => (Object.keys(MEMORY_UI[lang]) as MemoryUiKey[]).map((key) => ({ lang, key, text: MEMORY_UI[lang][key] })));
}

// ─────────────────────────────────────────────────────────────
// "Yahan kya ho raha hai" help cards, one per screen.
// what: 2–3 plain points. say: example commands that the router or the
// Action Registry handles (checked by shared/helpCards.test.ts).
// link: how this screen connects to the others (optional).
// Commands stay as spoken Hindi/English phrases in every UI language,
// because that is what the voice router understands today.
// kn/mr text is machine-written and unreviewed (HELP_UNREVIEWED).
// ─────────────────────────────────────────────────────────────
export type HelpScreen =
  | 'home' | 'promise-ledger' | 'commitment-detail' | 'chainmind' | 'futuresight'
  | 'visual-promise' | 'dispute-twin' | 'service-dna' | 'daily-hisaab' | 'settings' | 'guest' | 'anuvaad' | 'saakh' | 'shop' | 'galla' | 'baat-pakki' | 'ek-sauda' | 'awaaz-order' | 'bill-check' | 'worker-wages' | 'records' | 'command';

export const HELP_SCREENS: HelpScreen[] = [
  'home', 'promise-ledger', 'commitment-detail', 'chainmind', 'futuresight',
  'visual-promise', 'dispute-twin', 'service-dna', 'daily-hisaab', 'settings', 'guest', 'anuvaad', 'saakh', 'shop', 'galla', 'baat-pakki', 'ek-sauda', 'awaaz-order', 'bill-check', 'worker-wages', 'records', 'command',
];

export interface HelpContent { what: string[]; link?: string }

export const HELP_COMMANDS: Record<HelpScreen, string[]> = {
  home: ['Promise Ledger kholo', 'Sharma ji 2000 ka, 500 advance', 'aaj kitna kamaya', 'Sharma ji ka kitna baaki hai', 'kya update hai'],
  'promise-ledger': ['pehla order kholo', 'Sharma ji ka order kholo', 'Sharma ji ne 500 diye', 'peeche jao'],
  'commitment-detail': ['verify karo', 'hash details dikhao', 'Screen Glass part jodo', 'next', 'peeche jao'],
  chainmind: ['Screen Glass late hai', 'brake pad part jodo', 'Supplier ko phone karke pucho kapda kab aayega', 'FutureSight kholo'],
  futuresight: ['risk hai kya', 'kaunse order risk mein hain', 'ChainMind kholo', 'Promise Ledger kholo', 'peeche jao'],
  'visual-promise': ['Promise Ledger kholo', 'Sharma ji ka order kholo', 'peeche jao'],
  'dispute-twin': ['Sharma ji ka order kholo', 'panch bulao', 'Promise Ledger kholo', 'peeche jao'],
  'service-dna': ['Sharma ji ka order kholo', 'Promise Ledger kholo', 'peeche jao'],
  'daily-hisaab': ['aaj ka hisaab', 'is hafte kitna aaya', 'Sharma ji ne 500 diye', 'Promise Ledger kholo', 'peeche jao'],
  settings: ['gemini mode karo', 'classic mode karo', 'peeche jao'],
  guest: ['haan', 'nahi'],
  anuvaad: ['anuvaad shuru karo', 'grahak ki bhasha kannada', 'bhasha palto', 'anuvaad band karo'],
  shop: ['naya product', 'photo lo', 'saari products dikhao', 'kya order aaye', 'WhatsApp pe share karo'],
  galla: ['galla gino', '500 ke 5', 'ho gaya', 'expected dikhao', 'aise hi band karo'],
  'baat-pakki': ['sauda suno', 'sauda khatam', 'ruko', 'advance 500', 'phir se padho'],
  'awaaz-order': ['customer ka voice note hai', 'voice note check karo', 'Meena ne bheja hai', 'order banao', 'yeh wala chhodo'],
  records: ['database kholo', 'is mahine kitna kamaya', 'kitna paisa baaki hai', 'overdue orders dikhao', 'export karo'],
  'worker-wages': ['karigar Ramesh jodo, phone 98765 43210, Bengali bolta hai', 'blouse silai ka rate 150', 'Ramesh ne aaj 6 blouse aur 2 alteration kiye', 'Ramesh ko kitna dena hai', 'karigar ko hafta bhejo'],
  'bill-check': ['bill jaanch karo', 'yeh bill dekho', 'bill save karo', 'supplier ko message karo', 'Meena ka order risk mein daalo'],
  'ek-sauda': ['interpreter shuru karo', 'grahak Tamil bolta hai', 'nahi, Telugu', 'sauda likho', 'interpreter band karo'],
  command: ['Ravi ka order dikhao', 'aaj ka hisaab', 'ab Tamil mein bolo', 'ruko', 'bahar jao'],
  saakh: ['pichle 3 mahine', 'English mein dikhao', 'share karo', 'print karo', 'link band karo'],
};

const HELP: Record<VoiceAckLang, Record<HelpScreen, HelpContent>> = {
  hi: {
    home: { what: ['Aaj ke orders, baaki paisa aur risk ek jagah.', 'Bolkar order banaiye; "haan" ke baad hi save hota hai.'], link: 'Har order Promise Ledger mein jaata hai; wahin se baaki modules judte hain.' },
    'promise-ledger': { what: ['Sab orders ki list: grahak, total, advance, baaki.', 'Har badlaav timestamped record mein judta hai.'], link: 'Payment yahan darj ho to Daily Hisaab badalta hai.' },
    'commitment-detail': { what: ['Ek order ki poori jaankari aur timeline.', 'Neeche judi cheezein: parts, dispute, spec, service.'], link: 'Har judi row apna module kholti hai.' },
    chainmind: { what: ['Parts aur saamaan jo orders ke liye chahiye.', 'Har part ke saath dikhta hai kis order par asar hai.'], link: 'Yahan part late ho to FutureSight mein risk dikhta hai.' },
    futuresight: { what: ['Kaunse order late ho sakte hain, kaaran ke saath.', 'Yeh anumaan hai, pakki baat nahi.'], link: 'ChainMind ke late parts se yeh list banti hai.' },
    'visual-promise': { what: ['Design aur naap ki baatein jo grahak se tay hui.', 'Har spec apne order se judi hai.'], link: 'Spec ka order kholne ke liye "Order kholo" dabaiye.' },
    'dispute-twin': { what: ['Jahan grahak ne "Nahi" kaha, woh yahan aata hai.', 'Aapki baat aur grahak ki baat saath-saath.'], link: 'Grahak ke link par "Nahi" dabate hi yahan dikhta hai.' },
    'service-dna': { what: ['Grahak ki gaadi ya saamaan ki purani service.', 'Kya kaam hua, kitna kharch, agli service kab.'], link: 'Order ke andar "Service" row isi ko kholti hai.' },
    'daily-hisaab': { what: ['Kitna aaya, kitna baaki, kitna order hua.', 'Har payment ke baad turant badalta hai.'], link: 'Promise Ledger ke payment yahan judte hain.' },
    settings: { what: ['Dimaag ka mode chuniye: Gemini, Classic ya Auto.', 'Bina key ke Classic mode chalta hai.'] },
    anuvaad: { what: ['Aap aur grahak baari-baari bolte hain; Gemini anuvaad karta hai aur bolta hai.', 'Rakam aur tareekh code check karta hai; gadbad ho to chetavni.', 'Kuch save nahi hota.'], link: 'Anuvaad check karein: yeh machine anuvaad hai.' },
    saakh: { what: ['Aapke bole aur "haan" kiye len-den se bana record: aay, grahak, udhaar.', 'Har ginti ke neeche uski paribhasha.', 'Share link mein naam ya phone nahi hote; 7 din chalta hai.'], link: 'Wahi aankde jo Daily Hisaab aur Promise Ledger mein hain.' },
    galla: { what: ['Note gin kar boliye: "500 ke 5", "chillar 85". Kul code jodta hai, AI nahi.', 'Ho gaya bolne par aaj ke len-den se milata hai aur farak ki wajah sujhata hai.', 'Kharcha, nikale paise aur sudhaar "haan" ke baad hi likhe jaate hain.'], link: 'Aaj ka aaya paisa Daily Hisaab wala hi hai.' },
    command: { what: ['Seedha boliye; Zubaan har kaam ek chhote vaakya mein batate hue karti hai.', 'Gol ghere asli kadam hain: har ghera tabhi jalta hai jab woh kadam sach mein ho jaata hai.', 'Paisa, tareekh ya bhejna ho to woh rukti hai aur aapki "haan" ke baad hi save karti hai.'], link: 'Daayein taraf wahi module dikhta hai jo kaam chal raha hai.' },
    'baat-pakki': { what: ['"Sauda suno" boliye, phir grahak se aaram se mol-bhav kijiye (3 minute tak). Grahak ko bataiye ki baat suni ja rahi hai; awaaz save nahi hoti.', 'Final daam, ek ka ya total, advance aur tareekh code tay karta hai, AI nahi. Kuch saaf na ho to ek-ek sawaal.', 'Order aapke "haan" ke baad hi banta hai. Galti ho to boliye: "advance 300", "naam Ravi Kumar".'], link: 'Order Promise Ledger mein, kaise tay hua uske saath.' },
    'ek-sauda': { what: ['Aap apni bhasha mein, grahak apni bhasha mein boliye; Zubaan dono taraf anuvaad bolti hai.', 'Har number code check karta hai; number badla to woh anuvaad nahi bola jaata.', 'Sauda aapki "haan" ke baad hi save hota hai; grahak ki haan alag likhi jaati hai.'], link: 'Save hua sauda Promise Ledger mein order banta hai. Anuvaad machine ka hai.' },
    records: { what: ['Dukaan ka poora record ek jagah: order, payment, grahak, supplier, karigar aur gatividhi.', 'Har number code ne record se gina hai; yeh page kuch save nahi karta.', '"Is mahine kitna kamaya", "kitna paisa baaki hai", "overdue orders dikhao" boliye.'], link: 'Kisi line par click karke poori detail dekhiye ya module mein kholiye.' },
    'worker-wages': { what: ['Karigar ka kaam boliye: "Ramesh ne 6 blouse aur 2 alteration kiye".', 'Mazdoori, advance aur baaki code nikaalta hai; har cheez aapki "haan" ke baad save hoti hai.', 'Karigar apna hafta link par "Sahi" ya "Sahi nahi" dabakar pakka karta hai; audio nahi.'], link: 'Galti sudhaarne par nayi entry banti hai; purani nahi mitti.' },
    'bill-check': { what: ['Supplier ka bill camera ko dikhaiye ya photo/PDF daaliye; Zubaan use padhti hai.', 'Hisaab, maal ki ginti, pichhla rate, tareekh aur dobara aaya bill: sab code check karta hai.', 'Bill aur photo aapki "haan" ke baad hi save hote hain.'], link: 'Late maal se order par asar FutureSight mein dikhta hai.' },
    'awaaz-order': { what: ['Grahak ka voice note (WhatsApp .ogg bhi) daaliye; Zubaan sunkar draft order banati hai.', 'Tareekh aur kul code nikaalta hai; jo saaf nahi, woh aapse poochti hai.', 'Audio save nahi hota; order aapki "haan" ke baad hi banta hai.'], link: 'Save hua order Promise Ledger mein dikhta hai; grahak ko link WhatsApp se aap bhejte hain.' },
    shop: { what: ['Photo lo aur bolo: kya hai, daam, kitne piece. Daam aur ginti code padhta hai, AI nahi.', 'Grahak dukaan ke link par bolkar order request bhejte hain.', 'Order aapke "haan" ke baad hi banta hai; stock tab hi ghatta hai.'], link: 'Har request Promise Ledger mein order banti hai.' },
    guest: { what: ['Dukaandar ne aapka order bheja hai.', 'Sahi ho to "Haan", galat ho to "Nahi" dabaiye ya boliye.'] },
  },
  en: {
    home: { what: ["Today's orders, money due and risks in one place.", 'Speak an order; it is saved only after you say "haan".'], link: 'Every order goes to Promise Ledger; the other modules connect from there.' },
    'promise-ledger': { what: ['All orders: customer, total, advance, balance.', 'Every change is added to a timestamped record.'], link: 'A payment recorded here updates Daily Hisaab.' },
    'commitment-detail': { what: ['Everything about one order, with its timeline.', 'Below: linked parts, dispute, spec and service.'], link: 'Each linked row opens its module.' },
    chainmind: { what: ['Parts and material your orders need.', 'Each part shows which orders it affects.'], link: 'A delayed part here shows up as risk in FutureSight.' },
    futuresight: { what: ['Orders that may be late, with the reason.', 'This is a forecast (anumaan), not a certainty.'], link: 'Built from delayed parts in ChainMind.' },
    'visual-promise': { what: ['Design and measurement details agreed with the customer.', 'Each spec belongs to an order.'], link: 'Tap "Open order" to see the order a spec belongs to.' },
    'dispute-twin': { what: ['Orders where the customer said "No" show here.', 'Your version and the customer\'s, side by side.'], link: 'Appears as soon as the customer taps "No" on their link.' },
    'service-dna': { what: ['Past service of a customer\'s vehicle or item.', 'Work done, cost and next service date.'], link: 'The "Service" row inside an order opens this.' },
    'daily-hisaab': { what: ['Collected, balance due and total booked.', 'Updates right after every payment.'], link: 'Payments from Promise Ledger land here.' },
    settings: { what: ['Choose the brain mode: Gemini, Classic or Auto.', 'Classic mode works without any key.'] },
    anuvaad: { what: ['You and the customer take turns; Gemini translates and speaks it.', 'Code checks amounts and dates and warns if one is missing.', 'Nothing is saved.'], link: 'Check the translation: it is machine-made.' },
    saakh: { what: ['A record built from what you spoke and confirmed with "haan": income, customers, udhaar.', 'Each number has its definition below it.', 'The share link has no names or phone numbers and lasts 7 days.'], link: 'Same figures as Daily Hisaab and Promise Ledger.' },
    galla: { what: ['Count the notes aloud: "500 ke 5", "chillar 85". Code adds them up, not AI.', 'Say "ho gaya" to compare with today\'s records and hear likely reasons for a difference.', 'Expenses, cash taken out and corrections are written only after "haan".'], link: 'Today\'s receipts are the same as Daily Hisaab.' },
    command: { what: ['Just speak; Zubaan does the job and says what it is doing in one short sentence.', 'The circles are real steps: each one lights up only when that step has actually happened.', 'For money, dates or sending it stops and saves only after your "haan".'], link: 'The module for the current job is shown on the right.' },
    'baat-pakki': { what: ['Say "listen to the deal", then haggle with the customer as usual (up to 3 minutes). Tell the customer the talk is being heard; the audio is not saved.', 'Code decides the final price, each or total, advance and date, not AI. Anything unclear is asked one question at a time.', 'The order is made only after your "haan". To correct, say "advance 300" or "naam Ravi Kumar".'], link: 'The order goes to Promise Ledger with how it was agreed.' },
    'ek-sauda': { what: ['You speak your language, the customer speaks theirs; Zubaan says each turn in the other language.', 'Code checks every number; if a number changed, that translation is not spoken.', 'The deal is saved only after your "haan"; the customer\'s yes is noted separately.'], link: 'A saved deal becomes an order in Promise Ledger. Translations are machine-made.' },
    records: { what: ['The whole shop in one place: orders, payments, customers, suppliers, workers and activity.', 'Every number is counted by code from the records; this page never saves anything.', 'Say "how much did I earn this month", "who owes the most" or "show overdue orders".'], link: 'Click a row for the full detail, or open it in its module.' },
    'worker-wages': { what: ['Say the work: "Ramesh did 6 blouses and 2 alterations today".', 'Code computes wages, advances and the balance; each entry saves only after your "haan".', 'The worker confirms the week on a link with Correct / Not correct; no audio.'], link: 'A correction is a new entry; nothing earlier is erased.' },
    'bill-check': { what: ['Show a supplier bill to the camera or upload a photo/PDF; Zubaan reads it.', 'Code checks the maths, quantities, past rates, dates and repeated bills.', 'The bill and its photo are saved only after your "haan".'], link: 'An order put at risk by a late delivery shows in FutureSight.' },
    'awaaz-order': { what: ['Drop in a customer\'s voice note (WhatsApp .ogg too); Zubaan listens and makes a draft order.', 'Code works out the date and the total; she asks you only what is unclear.', 'The audio is not saved; the order is made only after your "haan".'], link: 'A saved order shows in Promise Ledger; you send the customer link on WhatsApp.' },
    shop: { what: ['Take a photo and say what it is, the price and how many. Code reads price and count, not AI.', 'Customers send order requests by voice on your shop link.', 'An order is made only after your "haan"; stock drops only then.'], link: 'Each request becomes an order in Promise Ledger.' },
    guest: { what: ['The shop has sent you your order.', 'Tap or say "Haan" if it is right, "Nahi" if not.'] },
  },
  kn: {
    home: { what: ['ಇಂದಿನ ಆರ್ಡರ್, ಬಾಕಿ ಹಣ ಮತ್ತು ಅಪಾಯ ಒಂದೇ ಕಡೆ.', 'ಮಾತಿನಲ್ಲಿ ಆರ್ಡರ್ ಹೇಳಿ; "ಹಾಂ" ನಂತರ ಮಾತ್ರ ಉಳಿಸಲಾಗುತ್ತದೆ.'], link: 'ಪ್ರತಿ ಆರ್ಡರ್ Promise Ledger ಗೆ ಹೋಗುತ್ತದೆ.' },
    'promise-ledger': { what: ['ಎಲ್ಲ ಆರ್ಡರ್: ಗ್ರಾಹಕ, ಒಟ್ಟು, ಮುಂಗಡ, ಬಾಕಿ.', 'ಪ್ರತಿ ಬದಲಾವಣೆ ಸಮಯಸಹಿತ ದಾಖಲೆಗೆ ಸೇರುತ್ತದೆ.'], link: 'ಇಲ್ಲಿ ಪಾವತಿ ದಾಖಲಿಸಿದರೆ Daily Hisaab ಬದಲಾಗುತ್ತದೆ.' },
    'commitment-detail': { what: ['ಒಂದು ಆರ್ಡರ್‌ನ ಪೂರ್ಣ ಮಾಹಿತಿ.', 'ಕೆಳಗೆ: ಭಾಗಗಳು, ವಿವಾದ, ಸ್ಪೆಕ್, ಸರ್ವೀಸ್.'], link: 'ಪ್ರತಿ ಸಾಲು ಅದರ ಮಾಡ್ಯೂಲ್ ತೆರೆಯುತ್ತದೆ.' },
    chainmind: { what: ['ಆರ್ಡರ್‌ಗಳಿಗೆ ಬೇಕಾದ ಭಾಗಗಳು.', 'ಪ್ರತಿ ಭಾಗ ಯಾವ ಆರ್ಡರ್ ಮೇಲೆ ಪರಿಣಾಮ ಬೀರುತ್ತದೆ ಎಂದು ತೋರಿಸುತ್ತದೆ.'], link: 'ಭಾಗ ತಡವಾದರೆ FutureSight ನಲ್ಲಿ ಅಪಾಯ ಕಾಣುತ್ತದೆ.' },
    futuresight: { what: ['ತಡವಾಗಬಹುದಾದ ಆರ್ಡರ್, ಕಾರಣದೊಂದಿಗೆ.', 'ಇದು ಅಂದಾಜು ಮಾತ್ರ.'], link: 'ChainMind ನ ತಡವಾದ ಭಾಗಗಳಿಂದ.' },
    'visual-promise': { what: ['ಗ್ರಾಹಕರೊಂದಿಗೆ ಒಪ್ಪಿದ ವಿನ್ಯಾಸ ವಿವರ.', 'ಪ್ರತಿ ಸ್ಪೆಕ್ ಒಂದು ಆರ್ಡರ್‌ಗೆ ಸೇರಿದೆ.'] },
    'dispute-twin': { what: ['ಗ್ರಾಹಕರು "ಇಲ್ಲ" ಎಂದ ಆರ್ಡರ್ ಇಲ್ಲಿ.', 'ನಿಮ್ಮ ಮಾತು ಮತ್ತು ಗ್ರಾಹಕರ ಮಾತು ಪಕ್ಕಪಕ್ಕ.'] },
    'service-dna': { what: ['ಗ್ರಾಹಕರ ವಾಹನದ ಹಳೆಯ ಸರ್ವೀಸ್.', 'ಕೆಲಸ, ಖರ್ಚು, ಮುಂದಿನ ಸರ್ವೀಸ್.'] },
    'daily-hisaab': { what: ['ಬಂದ ಹಣ, ಬಾಕಿ, ಒಟ್ಟು ಆರ್ಡರ್.', 'ಪ್ರತಿ ಪಾವತಿಯ ನಂತರ ತಕ್ಷಣ ಬದಲಾಗುತ್ತದೆ.'] },
    settings: { what: ['ಮೋಡ್ ಆಯ್ಕೆ: Gemini, Classic ಅಥವಾ Auto.', 'ಕೀ ಇಲ್ಲದೆ Classic ಮೋಡ್ ಕೆಲಸ ಮಾಡುತ್ತದೆ.'] },
    anuvaad: { what: ['ನೀವು ಮತ್ತು ಗ್ರಾಹಕರು ಸರದಿಯಲ್ಲಿ ಮಾತನಾಡಿ; Gemini ಅನುವಾದಿಸಿ ಹೇಳುತ್ತದೆ.', 'ಮೊತ್ತ ಮತ್ತು ದಿನಾಂಕವನ್ನು ಕೋಡ್ ಪರಿಶೀಲಿಸುತ್ತದೆ.', 'ಏನನ್ನೂ ಉಳಿಸುವುದಿಲ್ಲ.'], link: 'ಅನುವಾದ ಪರಿಶೀಲಿಸಿ: ಇದು ಯಂತ್ರ ಅನುವಾದ.' },
    saakh: { what: ['ನೀವು ಹೇಳಿ "ಹಾಂ" ಎಂದ ವ್ಯವಹಾರಗಳಿಂದ ದಾಖಲೆ: ಆದಾಯ, ಗ್ರಾಹಕರು, ಉದ್ರಿ.', 'ಪ್ರತಿ ಅಂಕಿಯ ಕೆಳಗೆ ಅದರ ಅರ್ಥ.', 'ಹಂಚುವ ಲಿಂಕ್‌ನಲ್ಲಿ ಹೆಸರು/ಫೋನ್ ಇಲ್ಲ; 7 ದಿನ.'] },
    galla: { what: ['ನೋಟುಗಳನ್ನು ಹೇಳಿ: "500 ರ 5", "ಚಿಲ್ಲರೆ 85". ಒಟ್ಟು ಕೋಡ್ ಮಾಡುತ್ತದೆ.', '"ಆಯ್ತು" ಎಂದಾಗ ಇಂದಿನ ದಾಖಲೆಗಳೊಂದಿಗೆ ಹೋಲಿಸುತ್ತದೆ.', 'ಖರ್ಚು ಮತ್ತು ತಿದ್ದುಪಡಿ "ಹೌದು" ನಂತರವೇ.'] },
    command: { what: ['ನೇರವಾಗಿ ಹೇಳಿ; Zubaan ಕೆಲಸ ಮಾಡುತ್ತಾ ಒಂದು ಚಿಕ್ಕ ವಾಕ್ಯದಲ್ಲಿ ಹೇಳುತ್ತದೆ.', 'ವೃತ್ತಗಳು ನಿಜವಾದ ಹಂತಗಳು: ಹಂತ ಮುಗಿದಾಗ ಮಾತ್ರ ಬೆಳಗುತ್ತವೆ.', 'ಹಣ, ದಿನಾಂಕ ಅಥವಾ ಕಳುಹಿಸುವುದು "ಹೌದು" ನಂತರವೇ ಉಳಿಸಲಾಗುತ್ತದೆ.'] },
    'baat-pakki': { what: ['"ಡೀಲ್ ಕೇಳು" ಹೇಳಿ, ನಂತರ ಗ್ರಾಹಕರೊಂದಿಗೆ ಚೌಕಾಸಿ ಮಾಡಿ (3 ನಿಮಿಷದವರೆಗೆ). ಧ್ವನಿ ಉಳಿಸುವುದಿಲ್ಲ.', 'ಅಂತಿಮ ಬೆಲೆ, ಮುಂಗಡ, ದಿನಾಂಕ ಕೋಡ್ ನಿರ್ಧರಿಸುತ್ತದೆ.', 'ನಿಮ್ಮ "ಹೌದು" ನಂತರವೇ ಆರ್ಡರ್.'] },
    'ek-sauda': { what: ['ನೀವು ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ, ಗ್ರಾಹಕರು ಅವರ ಭಾಷೆಯಲ್ಲಿ ಮಾತನಾಡಿ; Zubaan ಅನುವಾದ ಹೇಳುತ್ತದೆ.', 'ಪ್ರತಿ ಸಂಖ್ಯೆಯನ್ನು ಕೋಡ್ ಪರಿಶೀಲಿಸುತ್ತದೆ.', 'ನಿಮ್ಮ "ಹೌದು" ನಂತರವೇ ಡೀಲ್ ಉಳಿಸಲಾಗುತ್ತದೆ.'] },
    records: { what: ['ಅಂಗಡಿಯ ಎಲ್ಲಾ ದಾಖಲೆಗಳು ಒಂದೇ ಕಡೆ.', 'ಪ್ರತಿ ಸಂಖ್ಯೆಯನ್ನು ಕೋಡ್ ಲೆಕ್ಕ ಹಾಕುತ್ತದೆ.', '"ಡೇಟಾಬೇಸ್ ತೆರೆಯಿರಿ" ಎಂದು ಹೇಳಿ.'], link: 'ಸಾಲಿನ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ.' },
    'worker-wages': { what: ['ಕೆಲಸ ಹೇಳಿ: "ರಮೇಶ್ 6 ಬ್ಲೌಸ್ ಮಾಡಿದರು".', 'ಕೂಲಿ ಮತ್ತು ಬಾಕಿಯನ್ನು ಕೋಡ್ ಲೆಕ್ಕ ಹಾಕುತ್ತದೆ.', 'ಕೆಲಸಗಾರರು ಲಿಂಕ್‌ನಲ್ಲಿ ದೃಢೀಕರಿಸುತ್ತಾರೆ.'], link: 'ತಿದ್ದುಪಡಿ ಹೊಸ ನಮೂದು.' },
    'bill-check': { what: ['ಸರಬರಾಜುದಾರರ ಬಿಲ್ ಅನ್ನು ಕ್ಯಾಮೆರಾಗೆ ತೋರಿಸಿ ಅಥವಾ ಫೋಟೋ/PDF ಹಾಕಿ.', 'ಲೆಕ್ಕ, ಪ್ರಮಾಣ, ಹಳೆಯ ದರ, ದಿನಾಂಕವನ್ನು ಕೋಡ್ ಪರಿಶೀಲಿಸುತ್ತದೆ.', 'ನಿಮ್ಮ "ಹೌದು" ನಂತರವೇ ಬಿಲ್ ಉಳಿಸಲಾಗುತ್ತದೆ.'], link: 'ತಡವಾದ ಸರಕಿನ ಪರಿಣಾಮ FutureSight ನಲ್ಲಿ ಕಾಣುತ್ತದೆ.' },
    'awaaz-order': { what: ['ಗ್ರಾಹಕರ ವಾಯ್ಸ್ ನೋಟ್ (WhatsApp .ogg ಕೂಡ) ಹಾಕಿ; Zubaan ಕೇಳಿ ಡ್ರಾಫ್ಟ್ ಆರ್ಡರ್ ಮಾಡುತ್ತದೆ.', 'ದಿನಾಂಕ ಮತ್ತು ಒಟ್ಟು ಮೊತ್ತವನ್ನು ಕೋಡ್ ಲೆಕ್ಕ ಹಾಕುತ್ತದೆ; ಸ್ಪಷ್ಟವಿಲ್ಲದ್ದನ್ನು ಮಾತ್ರ ಕೇಳುತ್ತದೆ.', 'ಆಡಿಯೋ ಉಳಿಸುವುದಿಲ್ಲ; ನಿಮ್ಮ "ಹೌದು" ನಂತರವೇ ಆರ್ಡರ್.'], link: 'ಉಳಿಸಿದ ಆರ್ಡರ್ Promise Ledger ನಲ್ಲಿ ಕಾಣುತ್ತದೆ.' },
    shop: { what: ['ಫೋಟೋ ತೆಗೆದು ಹೇಳಿ: ಏನು, ಬೆಲೆ, ಎಷ್ಟು. ಬೆಲೆ ಮತ್ತು ಎಣಿಕೆಯನ್ನು ಕೋಡ್ ಓದುತ್ತದೆ.', 'ಗ್ರಾಹಕರು ಲಿಂಕ್‌ನಲ್ಲಿ ಮಾತಿನಲ್ಲಿ ವಿನಂತಿ ಕಳುಹಿಸುತ್ತಾರೆ.', 'ನಿಮ್ಮ "ಹಾಂ" ನಂತರವೇ ಆರ್ಡರ್.'] },
    guest: { what: ['ಅಂಗಡಿಯವರು ನಿಮ್ಮ ಆರ್ಡರ್ ಕಳುಹಿಸಿದ್ದಾರೆ.', 'ಸರಿಯಾಗಿದ್ದರೆ "ಹಾಂ", ಇಲ್ಲದಿದ್ದರೆ "ಇಲ್ಲ".'] },
  },
  mr: {
    home: { what: ['आजचे ऑर्डर, बाकी पैसे आणि धोका एकाच ठिकाणी.', 'बोलून ऑर्डर द्या; "हो" नंतरच सेव्ह होते.'], link: 'प्रत्येक ऑर्डर Promise Ledger मध्ये जाते.' },
    'promise-ledger': { what: ['सर्व ऑर्डर: ग्राहक, एकूण, आगाऊ, बाकी.', 'प्रत्येक बदल वेळेसह नोंदीत जोडला जातो.'], link: 'इथे पेमेंट नोंदवल्यास Daily Hisaab बदलतो.' },
    'commitment-detail': { what: ['एका ऑर्डरची पूर्ण माहिती.', 'खाली: पार्ट्स, वाद, स्पेक, सर्व्हिस.'], link: 'प्रत्येक ओळ तिचे मॉड्यूल उघडते.' },
    chainmind: { what: ['ऑर्डरसाठी लागणारे पार्ट्स.', 'प्रत्येक पार्ट कोणत्या ऑर्डरवर परिणाम करतो ते दिसते.'], link: 'पार्ट उशिरा आल्यास FutureSight मध्ये धोका दिसतो.' },
    futuresight: { what: ['उशीर होऊ शकणारे ऑर्डर, कारणासह.', 'हा अंदाज आहे.'], link: 'ChainMind मधील उशिरा पार्ट्सवरून.' },
    'visual-promise': { what: ['ग्राहकासोबत ठरलेले डिझाइन तपशील.', 'प्रत्येक स्पेक एका ऑर्डरचा आहे.'] },
    'dispute-twin': { what: ['ग्राहकाने "नाही" म्हटलेले ऑर्डर इथे.', 'तुमचे आणि ग्राहकाचे म्हणणे शेजारी.'] },
    'service-dna': { what: ['ग्राहकाच्या वाहनाची जुनी सर्व्हिस.', 'काम, खर्च, पुढची सर्व्हिस.'] },
    'daily-hisaab': { what: ['आलेले पैसे, बाकी, एकूण ऑर्डर.', 'प्रत्येक पेमेंटनंतर लगेच बदलते.'] },
    settings: { what: ['मोड निवडा: Gemini, Classic किंवा Auto.', 'की शिवाय Classic मोड चालतो.'] },
    anuvaad: { what: ['तुम्ही आणि ग्राहक आळीपाळीने बोला; Gemini भाषांतर करून बोलते.', 'रक्कम आणि तारीख कोड तपासतो; चूक असल्यास सूचना.', 'काहीही जतन होत नाही.'], link: 'भाषांतर तपासा: हे यंत्र भाषांतर आहे.' },
    saakh: { what: ['तुम्ही बोललेल्या आणि "हो" केलेल्या व्यवहारांचा रेकॉर्ड: उत्पन्न, ग्राहक, उधारी.', 'प्रत्येक आकड्याखाली त्याची व्याख्या.', 'शेअर लिंकमध्ये नाव/फोन नाही; 7 दिवस चालते.'] },
    galla: { what: ['नोटा सांगा: "500 च्या 5", "सुट्टे 85". बेरीज कोड करतो.', '"झाले" म्हटल्यावर आजच्या नोंदींशी जुळवतो.', 'खर्च आणि दुरुस्ती "हो" नंतरच.'] },
    command: { what: ['थेट बोला; Zubaan काम करताना एका छोट्या वाक्यात सांगते.', 'वर्तुळे खरी पायरी आहेत: पायरी पूर्ण झाल्यावरच उजळतात.', 'पैसे, तारीख किंवा पाठवणे "हो" नंतरच जतन होते.'] },
    'baat-pakki': { what: ['"सौदा ऐका" म्हणा, मग ग्राहकाशी घासाघीस करा (3 मिनिटांपर्यंत). आवाज साठवला जात नाही.', 'अंतिम किंमत, आगाऊ, तारीख कोड ठरवतो.', 'तुमच्या "हो" नंतरच ऑर्डर.'] },
    'ek-sauda': { what: ['तुम्ही तुमच्या भाषेत, ग्राहक त्यांच्या भाषेत बोला; Zubaan भाषांतर बोलते.', 'प्रत्येक आकडा कोड तपासतो.', 'तुमच्या "हो" नंतरच सौदा जतन होतो.'] },
    records: { what: ['दुकानाच्या सर्व नोंदी एकाच ठिकाणी.', 'प्रत्येक आकडा कोड मोजतो.', '"डेटाबेस उघडा" म्हणा.'], link: 'ओळीवर क्लिक करा.' },
    'worker-wages': { what: ['काम सांगा: "रमेशने 6 ब्लाउज केले".', 'मजुरी आणि बाकी कोड काढतो.', 'कारागीर लिंकवर खात्री करतो.'], link: 'दुरुस्ती नवी नोंद असते.' },
    'bill-check': { what: ['पुरवठादाराचे बिल कॅमेऱ्याला दाखवा किंवा फोटो/PDF टाका.', 'हिशोब, प्रमाण, जुना दर, तारीख कोड तपासतो.', 'तुमच्या "हो" नंतरच बिल जतन होते.'], link: 'उशिरा मालाचा परिणाम FutureSight मध्ये दिसतो.' },
    'awaaz-order': { what: ['ग्राहकाची व्हॉइस नोट (WhatsApp .ogg सुद्धा) टाका; Zubaan ऐकून ड्राफ्ट ऑर्डर बनवते.', 'तारीख आणि एकूण रक्कम कोड काढतो; जे स्पष्ट नाही तेच विचारते.', 'ऑडिओ जतन होत नाही; तुमच्या "हो" नंतरच ऑर्डर बनते.'], link: 'जतन केलेली ऑर्डर Promise Ledger मध्ये दिसते.' },
    shop: { what: ['फोटो काढा आणि सांगा: काय, किंमत, किती. किंमत आणि संख्या कोड वाचतो.', 'ग्राहक लिंकवर बोलून विनंती पाठवतात.', 'तुमच्या "हो" नंतरच ऑर्डर.'] },
    guest: { what: ['दुकानदाराने तुमचा ऑर्डर पाठवला आहे.', 'बरोबर असेल तर "हो", नाहीतर "नाही".'] },
  },
};

export const HELP_UNREVIEWED: VoiceAckLang[] = ['kn', 'mr'];

export type HelpLabelKey = 'whatTitle' | 'sayTitle' | 'chip' | 'close';
const HELP_LABELS: Record<VoiceAckLang, Record<HelpLabelKey, string>> = {
  hi: { whatTitle: 'Yahan kya ho raha hai', sayTitle: 'Aap kya bol sakte hain', chip: 'Madad', close: 'Band karo' },
  en: { whatTitle: "What's happening", sayTitle: 'What you can say', chip: 'Help', close: 'Close' },
  kn: { whatTitle: 'ಇಲ್ಲಿ ಏನಾಗುತ್ತಿದೆ', sayTitle: 'ನೀವು ಏನು ಹೇಳಬಹುದು', chip: 'ಸಹಾಯ', close: 'ಮುಚ್ಚಿ' },
  mr: { whatTitle: 'इथे काय चालू आहे', sayTitle: 'तुम्ही काय बोलू शकता', chip: 'मदत', close: 'बंद करा' },
};

export function helpContent(lang: string | null | undefined, screen: HelpScreen): HelpContent & { say: string[] } {
  const l = voiceAckLang(lang);
  const c = HELP[l][screen] || HELP.hi[screen];
  return { ...c, say: HELP_COMMANDS[screen].map((x) => sayExample(x, lang)) };
}

export function helpLabel(lang: string | null | undefined, key: HelpLabelKey): string {
  return HELP_LABELS[voiceAckLang(lang)][key] || HELP_LABELS.hi[key];
}

/** The help text read aloud: the "what" points and the link line, in one go. */
export function helpSpoken(lang: string | null | undefined, screen: HelpScreen): string {
  const c = helpContent(lang, screen);
  return [...c.what, c.link || ''].filter(Boolean).join(' ');
}

// ─────────────────────────────────────────────────────────────
// Ask your shop: spoken answers. Slots are filled by code (names, amounts, dates, counts).
// kn/mr unreviewed. Banned words: proof, legally binding, guaranteed, will.
// ─────────────────────────────────────────────────────────────
export type AskKey =
  | 'balanceOne' | 'balanceZero' | 'noCustomer' | 'whichCustomer' | 'dueSome' | 'dueNone'
  | 'earnings' | 'statusLine' | 'noOrder' | 'riskSome' | 'riskNone' | 'disputesSome' | 'disputesNone'
  | 'openHint' | 'andMore' | 'range.today' | 'range.tomorrow' | 'range.this_week' | 'range.this_month' | 'range.all'
  | 'status.private_note' | 'status.confirmed' | 'status.disputed' | 'status.delivered' | 'status.draft' | 'noDate'
  | 'title.customer_balance' | 'title.orders_due' | 'title.earnings' | 'title.order_status' | 'title.at_risk_orders' | 'title.open_disputes';

export const ASK_UNREVIEWED: VoiceAckLang[] = ['kn', 'mr'];

const ASK: Record<VoiceAckLang, Record<AskKey, string>> = {
  hi: {
    balanceOne: '{name} ka {amount} rupaye baaki hai',
    balanceZero: '{name} ka kuch baaki nahi hai',
    noCustomer: '{name} naam ka koi grahak nahi mila',
    whichCustomer: 'Kaunse {name}? {options}',
    dueSome: '{range} {n} order dene hain: {names}',
    dueNone: '{range} koi order dena nahi hai',
    earnings: '{range} {amount} rupaye jama hue',
    statusLine: '{name} ka order: {status}, delivery {date}, baaki {amount} rupaye',
    noOrder: '{name} ka koi order nahi mila',
    riskSome: '{n} order risk mein ho sakte hain (anumaan): {names}',
    riskNone: 'Koi order risk mein nahi dikh raha',
    disputesSome: '{n} jhagde khule hain: {names}',
    disputesNone: 'Koi jhagda khula nahi hai',
    openHint: 'Kholne ke liye "kholo" boliye',
    andMore: 'aur {n}',
    'range.today': 'Aaj', 'range.tomorrow': 'Kal', 'range.this_week': 'Is hafte', 'range.this_month': 'Is mahine', 'range.all': 'Ab tak',
    'status.private_note': 'grahak ki pushti baaki', 'status.confirmed': 'dono ne maana', 'status.disputed': 'jhagda khula',
    'status.delivered': 'de diya', 'status.draft': 'draft', noDate: 'tay nahi',
    'title.customer_balance': 'Grahak ka baaki', 'title.orders_due': 'Dene wale order', 'title.earnings': 'Jama hua',
    'title.order_status': 'Order ka haal', 'title.at_risk_orders': 'Risk mein order (anumaan)', 'title.open_disputes': 'Khule jhagde',
  },
  en: {
    balanceOne: '{name} owes {amount} rupees',
    balanceZero: '{name} owes nothing',
    noCustomer: 'No customer named {name}',
    whichCustomer: 'Which {name}? {options}',
    dueSome: '{n} orders due {range}: {names}',
    dueNone: 'No orders due {range}',
    earnings: '{amount} rupees collected {range}',
    statusLine: "{name}'s order: {status}, delivery {date}, {amount} rupees due",
    noOrder: 'No order found for {name}',
    riskSome: '{n} orders may be at risk (anumaan): {names}',
    riskNone: 'No order looks at risk',
    disputesSome: '{n} open disputes: {names}',
    disputesNone: 'No open disputes',
    openHint: 'Say "kholo" to open it',
    andMore: 'and {n} more',
    'range.today': 'today', 'range.tomorrow': 'tomorrow', 'range.this_week': 'this week', 'range.this_month': 'this month', 'range.all': 'so far',
    'status.private_note': 'waiting for the customer', 'status.confirmed': 'agreed by both', 'status.disputed': 'disputed',
    'status.delivered': 'delivered', 'status.draft': 'draft', noDate: 'not set',
    'title.customer_balance': 'Customer balance', 'title.orders_due': 'Orders due', 'title.earnings': 'Collected',
    'title.order_status': 'Order status', 'title.at_risk_orders': 'Orders at risk (anumaan)', 'title.open_disputes': 'Open disputes',
  },
  kn: {
    balanceOne: '{name} ಅವರ {amount} ರೂಪಾಯಿ ಬಾಕಿ ಇದೆ',
    balanceZero: '{name} ಅವರದು ಏನೂ ಬಾಕಿ ಇಲ್ಲ',
    noCustomer: '{name} ಎಂಬ ಗ್ರಾಹಕರು ಸಿಗಲಿಲ್ಲ',
    whichCustomer: 'ಯಾವ {name}? {options}',
    dueSome: '{range} {n} ಆರ್ಡರ್ ಕೊಡಬೇಕು: {names}',
    dueNone: '{range} ಯಾವ ಆರ್ಡರ್ ಕೊಡಬೇಕಿಲ್ಲ',
    earnings: '{range} {amount} ರೂಪಾಯಿ ಬಂದಿದೆ',
    statusLine: '{name} ಅವರ ಆರ್ಡರ್: {status}, ಡೆಲಿವರಿ {date}, ಬಾಕಿ {amount} ರೂಪಾಯಿ',
    noOrder: '{name} ಅವರ ಆರ್ಡರ್ ಸಿಗಲಿಲ್ಲ',
    riskSome: '{n} ಆರ್ಡರ್ ಅಪಾಯದಲ್ಲಿರಬಹುದು (ಅಂದಾಜು): {names}',
    riskNone: 'ಯಾವ ಆರ್ಡರ್ ಅಪಾಯದಲ್ಲಿ ಕಾಣುತ್ತಿಲ್ಲ',
    disputesSome: '{n} ವಿವಾದಗಳು ತೆರೆದಿವೆ: {names}',
    disputesNone: 'ಯಾವ ವಿವಾದವೂ ತೆರೆದಿಲ್ಲ',
    openHint: 'ತೆರೆಯಲು "ತೆರೆಯಿರಿ" ಎನ್ನಿ',
    andMore: 'ಮತ್ತು {n}',
    'range.today': 'ಇಂದು', 'range.tomorrow': 'ನಾಳೆ', 'range.this_week': 'ಈ ವಾರ', 'range.this_month': 'ಈ ತಿಂಗಳು', 'range.all': 'ಇಲ್ಲಿಯವರೆಗೆ',
    'status.private_note': 'ಗ್ರಾಹಕರ ಒಪ್ಪಿಗೆ ಬಾಕಿ', 'status.confirmed': 'ಇಬ್ಬರೂ ಒಪ್ಪಿದ್ದಾರೆ', 'status.disputed': 'ವಿವಾದ ತೆರೆದಿದೆ',
    'status.delivered': 'ಕೊಟ್ಟಾಗಿದೆ', 'status.draft': 'ಕರಡು', noDate: 'ನಿಗದಿಯಾಗಿಲ್ಲ',
    'title.customer_balance': 'ಗ್ರಾಹಕರ ಬಾಕಿ', 'title.orders_due': 'ಕೊಡಬೇಕಾದ ಆರ್ಡರ್', 'title.earnings': 'ಬಂದ ಹಣ',
    'title.order_status': 'ಆರ್ಡರ್ ಸ್ಥಿತಿ', 'title.at_risk_orders': 'ಅಪಾಯದ ಆರ್ಡರ್ (ಅಂದಾಜು)', 'title.open_disputes': 'ತೆರೆದ ವಿವಾದಗಳು',
  },
  mr: {
    balanceOne: '{name} यांचे {amount} रुपये बाकी आहेत',
    balanceZero: '{name} यांचे काहीही बाकी नाही',
    noCustomer: '{name} नावाचा ग्राहक सापडला नाही',
    whichCustomer: 'कोणते {name}? {options}',
    dueSome: '{range} {n} ऑर्डर द्यायच्या आहेत: {names}',
    dueNone: '{range} कोणतीही ऑर्डर द्यायची नाही',
    earnings: '{range} {amount} रुपये जमा झाले',
    statusLine: '{name} यांची ऑर्डर: {status}, डिलिव्हरी {date}, बाकी {amount} रुपये',
    noOrder: '{name} यांची ऑर्डर सापडली नाही',
    riskSome: '{n} ऑर्डर धोक्यात असू शकतात (अंदाज): {names}',
    riskNone: 'कोणतीही ऑर्डर धोक्यात दिसत नाही',
    disputesSome: '{n} वाद चालू आहेत: {names}',
    disputesNone: 'कोणताही वाद चालू नाही',
    openHint: 'उघडण्यासाठी "उघडा" बोला',
    andMore: 'आणि {n}',
    'range.today': 'आज', 'range.tomorrow': 'उद्या', 'range.this_week': 'या आठवड्यात', 'range.this_month': 'या महिन्यात', 'range.all': 'आतापर्यंत',
    'status.private_note': 'ग्राहकाची पुष्टी बाकी', 'status.confirmed': 'दोघांनी मान्य केले', 'status.disputed': 'वाद चालू',
    'status.delivered': 'दिली', 'status.draft': 'मसुदा', noDate: 'ठरलेली नाही',
    'title.customer_balance': 'ग्राहकाची बाकी', 'title.orders_due': 'द्यायच्या ऑर्डर', 'title.earnings': 'जमा',
    'title.order_status': 'ऑर्डर स्थिती', 'title.at_risk_orders': 'धोक्यातील ऑर्डर (अंदाज)', 'title.open_disputes': 'चालू वाद',
  },
};

/** An answer line from its template; every {slot} is filled by code. */
export function askText(lang: string | null | undefined, key: AskKey, vars: Record<string, string | number> = {}): string {
  const l = voiceAckLang(lang);
  const tpl = ASK[l][key] ?? ASK.hi[key];
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

export function allAskTemplates(): Array<{ lang: VoiceAckLang; key: AskKey; text: string }> {
  return (Object.keys(ASK) as VoiceAckLang[]).flatMap((lang) => (Object.keys(ASK[lang]) as AskKey[]).map((key) => ({ lang, key, text: ASK[lang][key] })));
}
