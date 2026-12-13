// shared/linkCard.ts — the owner-side text of the customer-link card (the card after an order is made, the QR, the
// order screen's link box). It follows the APP language: English, or Hindi in Devanagari (never Roman Hindi).
// What the customer reads (their page, the WhatsApp text) uses the customer's language instead.

export type LinkCardKey =
  | 'ready' | 'linkTitle' | 'making' | 'sent' | 'notSent' | 'copy' | 'copied' | 'whatsapp' | 'scan' | 'bigQr' | 'waiting' | 'confirmed' | 'disputed'
  | 'lanNote' | 'localNote' | 'shareNote';

const T: Record<LinkCardKey, { en: string; hi: string }> = {
  ready: { en: 'Customer link ready', hi: 'ग्राहक का लिंक तैयार' },
  linkTitle: { en: "Customer link (to hear the customer's yes)", hi: 'ग्राहक का लिंक (ग्राहक की हाँ सुनने के लिए)' },
  making: { en: 'Making the link…', hi: 'लिंक बन रहा है…' },
  sent: { en: 'Sent to the customer', hi: 'ग्राहक को भेजा गया' },
  notSent: { en: 'Not sent to the customer yet', hi: 'ग्राहक को अभी नहीं भेजा' },
  copy: { en: 'Copy link', hi: 'लिंक कॉपी करो' },
  copied: { en: 'Link copied', hi: 'लिंक कॉपी हो गया' },
  whatsapp: { en: 'Open WhatsApp', hi: 'WhatsApp खोलो' },
  scan: { en: 'Scan to confirm', hi: 'स्कैन करके पुष्टि करें' },
  bigQr: { en: 'Show a big QR', hi: 'बड़ा QR दिखाओ' },
  waiting: { en: "Waiting for the customer's reply", hi: 'ग्राहक के जवाब का इंतज़ार' },
  confirmed: { en: 'Customer confirmed', hi: 'ग्राहक ने पुष्टि की' },
  disputed: { en: 'Customer said it is not right', hi: 'ग्राहक ने कहा सही नहीं है' },
  lanNote: { en: 'The phone must be on the same Wi-Fi or hotspot as this laptop.', hi: 'फ़ोन इसी लैपटॉप वाले Wi-Fi या हॉटस्पॉट पर होना चाहिए।' },
  localNote: { en: 'This link works only on this computer. Run npm run share to get a link for phones.', hi: 'यह लिंक सिर्फ़ इसी कंप्यूटर पर चलेगा। फ़ोन के लिए लिंक पाने को npm run share चलाइए।' },
  shareNote: { en: 'Works on any phone with internet.', hi: 'इंटरनेट वाले किसी भी फ़ोन पर चलेगा।' },
};

/** uiLang: the app language ('en', 'hi', 'en-IN', 'hi-IN' …). Anything but Hindi shows English. */
export function linkCardText(key: LinkCardKey, uiLang: string | null | undefined): string {
  return String(uiLang || 'en').toLowerCase().startsWith('hi') ? T[key].hi : T[key].en;
}

export type LinkBaseKind = 'share' | 'lan' | 'local';
/** Which address a customer link uses: the npm run share tunnel / PUBLIC_BASE_URL, the laptop's Wi-Fi IP, or localhost. */
export function linkBaseKind(link: string | null | undefined): LinkBaseKind {
  const h = (() => { try { return new URL(String(link || '')).hostname; } catch { return ''; } })();
  if (!h || /^(localhost|127\.0\.0\.1|\[?::1\]?|0\.0\.0\.0)$/i.test(h)) return 'local';
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(h) || /\.local$/i.test(h)) return 'lan';
  return 'share';
}
export function linkBaseNote(link: string | null | undefined, uiLang: string | null | undefined): string {
  const k = linkBaseKind(link);
  return linkCardText(k === 'lan' ? 'lanNote' : k === 'local' ? 'localNote' : 'shareNote', uiLang);
}

/** The short WhatsApp line for a saved order when the full code-made message cannot be fetched: the customer's language
 *  (else the app language). en, hi (Devanagari), kn, ta; anything else falls back to English. */
const ORDER_SAVED_WA: Record<string, (link: string) => string> = {
  en: (l) => `Namaste, your order is recorded. Please check it and reply here: ${l}`,
  hi: (l) => `नमस्ते, आपका ऑर्डर दर्ज हो गया है। कृपया देखकर यहाँ जवाब दें: ${l}`,
  kn: (l) => `ನಮಸ್ಕಾರ, ನಿಮ್ಮ ಆರ್ಡರ್ ದಾಖಲಾಗಿದೆ. ದಯವಿಟ್ಟು ನೋಡಿ ಇಲ್ಲಿ ಉತ್ತರಿಸಿ: ${l}`,
  ta: (l) => `வணக்கம், உங்கள் ஆர்டர் பதிவு செய்யப்பட்டது. தயவுசெய்து பார்த்து இங்கே பதில் அளியுங்கள்: ${l}`,
};
export function orderSavedWaLine(lang: string | null | undefined, link: string): string {
  const k = String(lang || 'en').toLowerCase().split(/[-_]/)[0];
  return (ORDER_SAVED_WA[k] || ORDER_SAVED_WA.en)(link);
}
