// shared/shopWindowText.ts — Bolo Aur Becho spoken/visible lines (hi/en/kn/mr; kn/mr unreviewed).
// Money and quantities are filled in by code; no template is machine-translated at run time.
import type { VoiceAckLang } from './i18n.js';

export type ShopTextKey =
  | 'cameraOn' | 'cameraOff' | 'captured' | 'thinking' | 'askPrice' | 'askQty' | 'unclearPrice' | 'unclearQty' | 'readback' | 'saved' | 'cancelled'
  | 'noAi' | 'listNone' | 'listSome' | 'askSetPrice' | 'priceSet' | 'askOut' | 'outSet' | 'notFoundProduct' | 'shareShop' | 'reqNone' | 'reqSome'
  | 'reqAccepted' | 'badge' | 'noCamera' | 'needPhoto'
  | 'c.greet' | 'c.askColour' | 'c.askQty' | 'c.tooMany' | 'c.askName' | 'c.askPhone' | 'c.badPhone' | 'c.confirm' | 'c.sent' | 'c.cancelled'
  | 'c.outOfStock' | 'c.rateLimited' | 'c.notice' | 'c.price' | 'c.available' | 'c.unavailable' | 'c.ownerVoice' | 'c.orderByVoice' | 'c.anuvaad'
  | 'c.listening' | 'c.noSpeech' | 'c.typeInstead' | 'c.send';

const T: Record<VoiceAckLang, Record<ShopTextKey, string>> = {
  hi: {
    cameraOn: 'Camera chalu. "Photo lo" boliye.', cameraOff: 'Camera band.', captured: 'Photo li. Ab product ke baare mein boliye: kya hai, daam aur kitne piece.',
    thinking: 'Dekh raha hoon…', askPrice: 'Daam kitna hai?', askQty: 'Kitne piece hain?',
    unclearPrice: 'Daam saaf nahi suna. Sirf rakam boliye, jaise "teen hazaar".', unclearQty: 'Ginti saaf nahi suni. Poore piece boliye, jaise "paanch piece".',
    readback: '{name}, {price} rupaye, {qty} piece. Save karoon? Haan bolein.', saved: 'Product save ho gaya.', cancelled: 'Theek hai, save nahi kiya.',
    noAi: 'AI sujhav nahi mila; aapke bole shabd hi vivaran hain.', listNone: 'Abhi koi product nahi hai.', listSome: '{n} product: {names}',
    askSetPrice: '{name} ka daam {price} rupaye karoon? Haan bolein.', priceSet: '{name} ka daam ab {price} rupaye.',
    askOut: '{name} ka stock khatam karoon? Haan bolein.', outSet: '{name}: stock khatam.', notFoundProduct: '"{name}" naam ka product nahi mila.',
    shareShop: 'Dukaan ka link taiyaar. WhatsApp button dabaiye — yeh apne aap post nahi hota.',
    reqNone: 'Koi naya order request nahi hai.', reqSome: '{n} naye request. Pehla: {name}, {qty} {product}{variant}, {total} rupaye.',
    reqAccepted: 'Order ban gaya; {product} ke {left} piece bache. Grahak ko batane ke liye WhatsApp button dabaiye.', badge: '{n} naye request',
    noCamera: 'Camera nahi khula. Browser mein camera ki ijaazat dein, phir "naya product" boliye.', needPhoto: 'Pehle "photo lo" boliye.',
    'c.greet': 'Namaste! {product}, {price} rupaye. Kya chahiye? Rang aur kitne, boliye.', 'c.askColour': 'Kaunsa rang? {colours}', 'c.askQty': 'Kitne chahiye?',
    'c.tooMany': 'Abhi sirf {n} bache hain. Kitne chahiye?', 'c.askName': 'Aapka naam?', 'c.askPhone': 'Aapka 10 ank ka mobile number?',
    'c.badPhone': 'Number saaf nahi mila. 10 ank boliye.', 'c.confirm': '{qty} {product}{variant}, kul {total} rupaye. {name}, {phone}. Dukaan ko bhej doon? Haan boliye.',
    'c.sent': 'Aapka request dukaan ko mil gaya. Dukaandar pakka karke WhatsApp par batate hain.', 'c.cancelled': 'Theek hai, kuch nahi bheja.',
    'c.outOfStock': 'Yeh abhi stock mein nahi hai.', 'c.rateLimited': 'Bahut saari koshish ho gayi. Thodi der baad dobara koshish karein.',
    'c.notice': 'Yeh order request hai, pakka order nahi. Aapki awaaz save nahi hoti.', 'c.price': 'Daam', 'c.available': 'Uplabdh', 'c.unavailable': 'Stock khatam',
    'c.ownerVoice': 'Dukaandar ki awaaz suniye', 'c.orderByVoice': 'Bolkar order karein', 'c.anuvaad': 'anuvaad', 'c.listening': 'Sun raha hoon…',
    'c.noSpeech': 'Is browser mein bolkar order nahi hota. Neeche likhiye.', 'c.typeInstead': 'Ya yahan likhiye', 'c.send': 'Bhejo',
  },
  en: {
    cameraOn: 'Camera on. Say "photo lo".', cameraOff: 'Camera off.', captured: 'Photo taken. Now describe it: what it is, the price and how many pieces.',
    thinking: 'Looking…', askPrice: 'What is the price?', askQty: 'How many pieces?',
    unclearPrice: 'I did not catch the price. Say just the amount, like "three thousand".', unclearQty: 'I did not catch the count. Say whole pieces, like "five pieces".',
    readback: '{name}, {price} rupees, {qty} pieces. Save it? Say haan.', saved: 'Product saved.', cancelled: 'OK, not saved.',
    noAi: 'No AI suggestion; your own words are the description.', listNone: 'No products yet.', listSome: '{n} products: {names}',
    askSetPrice: 'Set {name} to {price} rupees? Say haan.', priceSet: '{name} is now {price} rupees.',
    askOut: 'Mark {name} out of stock? Say haan.', outSet: '{name}: out of stock.', notFoundProduct: 'No product named "{name}".',
    shareShop: 'Shop link ready. Tap the WhatsApp button — nothing is posted automatically.',
    reqNone: 'No new order requests.', reqSome: '{n} new requests. First: {name}, {qty} {product}{variant}, {total} rupees.',
    reqAccepted: 'Order created; {left} {product} left. Tap the WhatsApp button to tell the customer.', badge: '{n} new requests',
    noCamera: 'The camera did not open. Allow the camera in the browser, then say "naya product".', needPhoto: 'Say "photo lo" first.',
    'c.greet': 'Hello! {product}, {price} rupees. What would you like? Say the colour and how many.', 'c.askColour': 'Which colour? {colours}', 'c.askQty': 'How many?',
    'c.tooMany': 'Only {n} left right now. How many?', 'c.askName': 'Your name?', 'c.askPhone': 'Your 10-digit mobile number?',
    'c.badPhone': 'I did not get the number. Say the 10 digits.', 'c.confirm': '{qty} {product}{variant}, total {total} rupees. {name}, {phone}. Send to the shop? Say yes.',
    'c.sent': 'The shop has your request. The owner confirms on WhatsApp.', 'c.cancelled': 'OK, nothing was sent.',
    'c.outOfStock': 'This is out of stock right now.', 'c.rateLimited': 'Too many tries. Please try again a little later.',
    'c.notice': 'This is an order request, not a confirmed order. Your voice is not saved.', 'c.price': 'Price', 'c.available': 'Available', 'c.unavailable': 'Out of stock',
    'c.ownerVoice': "Hear the owner's voice", 'c.orderByVoice': 'Order by voice', 'c.anuvaad': 'anuvaad', 'c.listening': 'Listening…',
    'c.noSpeech': 'Voice ordering does not work in this browser. Type below.', 'c.typeInstead': 'Or type here', 'c.send': 'Send',
  },
  kn: {
    cameraOn: 'ಕ್ಯಾಮೆರಾ ಆನ್. "ಫೋಟೋ ತೆಗೆ" ಎನ್ನಿ.', cameraOff: 'ಕ್ಯಾಮೆರಾ ಆಫ್.', captured: 'ಫೋಟೋ ತೆಗೆಯಲಾಗಿದೆ. ಈಗ ಹೇಳಿ: ಏನು, ಬೆಲೆ, ಎಷ್ಟು ಪೀಸ್.',
    thinking: 'ನೋಡುತ್ತಿದ್ದೇನೆ…', askPrice: 'ಬೆಲೆ ಎಷ್ಟು?', askQty: 'ಎಷ್ಟು ಪೀಸ್ ಇವೆ?',
    unclearPrice: 'ಬೆಲೆ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಲಿಲ್ಲ. ಮೊತ್ತ ಮಾತ್ರ ಹೇಳಿ.', unclearQty: 'ಎಣಿಕೆ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ಪೂರ್ಣ ಪೀಸ್ ಹೇಳಿ.',
    readback: '{name}, {price} ರೂಪಾಯಿ, {qty} ಪೀಸ್. ಉಳಿಸಲೇ? ಹಾಂ ಎನ್ನಿ.', saved: 'ಉತ್ಪನ್ನ ಉಳಿಸಲಾಗಿದೆ.', cancelled: 'ಸರಿ, ಉಳಿಸಲಿಲ್ಲ.',
    noAi: 'AI ಸಲಹೆ ಇಲ್ಲ; ನಿಮ್ಮ ಮಾತೇ ವಿವರಣೆ.', listNone: 'ಇನ್ನೂ ಉತ್ಪನ್ನಗಳಿಲ್ಲ.', listSome: '{n} ಉತ್ಪನ್ನಗಳು: {names}',
    askSetPrice: '{name} ಬೆಲೆ {price} ರೂಪಾಯಿ ಮಾಡಲೇ? ಹಾಂ ಎನ್ನಿ.', priceSet: '{name} ಈಗ {price} ರೂಪಾಯಿ.',
    askOut: '{name} ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ ಎಂದು ಹಾಕಲೇ? ಹಾಂ ಎನ್ನಿ.', outSet: '{name}: ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ.', notFoundProduct: '"{name}" ಉತ್ಪನ್ನ ಸಿಗಲಿಲ್ಲ.',
    shareShop: 'ಅಂಗಡಿ ಲಿಂಕ್ ಸಿದ್ಧ. WhatsApp ಬಟನ್ ಒತ್ತಿ — ತಾನಾಗಿ ಪೋಸ್ಟ್ ಆಗುವುದಿಲ್ಲ.',
    reqNone: 'ಹೊಸ ಆರ್ಡರ್ ವಿನಂತಿ ಇಲ್ಲ.', reqSome: '{n} ಹೊಸ ವಿನಂತಿಗಳು. ಮೊದಲನೆಯದು: {name}, {qty} {product}{variant}, {total} ರೂಪಾಯಿ.',
    reqAccepted: 'ಆರ್ಡರ್ ಆಯಿತು; {product} {left} ಉಳಿದಿವೆ. ಗ್ರಾಹಕರಿಗೆ ತಿಳಿಸಲು WhatsApp ಬಟನ್ ಒತ್ತಿ.', badge: '{n} ಹೊಸ ವಿನಂತಿ',
    noCamera: 'ಕ್ಯಾಮೆರಾ ತೆರೆಯಲಿಲ್ಲ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿ ನೀಡಿ.', needPhoto: 'ಮೊದಲು "ಫೋಟೋ ತೆಗೆ" ಎನ್ನಿ.',
    'c.greet': 'ನಮಸ್ಕಾರ! {product}, {price} ರೂಪಾಯಿ. ಏನು ಬೇಕು? ಬಣ್ಣ ಮತ್ತು ಎಷ್ಟು ಎಂದು ಹೇಳಿ.', 'c.askColour': 'ಯಾವ ಬಣ್ಣ? {colours}', 'c.askQty': 'ಎಷ್ಟು ಬೇಕು?',
    'c.tooMany': 'ಈಗ {n} ಮಾತ್ರ ಉಳಿದಿವೆ. ಎಷ್ಟು ಬೇಕು?', 'c.askName': 'ನಿಮ್ಮ ಹೆಸರು?', 'c.askPhone': 'ನಿಮ್ಮ 10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ?',
    'c.badPhone': 'ಸಂಖ್ಯೆ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. 10 ಅಂಕಿ ಹೇಳಿ.', 'c.confirm': '{qty} {product}{variant}, ಒಟ್ಟು {total} ರೂಪಾಯಿ. {name}, {phone}. ಅಂಗಡಿಗೆ ಕಳುಹಿಸಲೇ? ಹೌದು ಎನ್ನಿ.',
    'c.sent': 'ನಿಮ್ಮ ವಿನಂತಿ ಅಂಗಡಿಗೆ ತಲುಪಿದೆ. ಮಾಲೀಕರು WhatsApp ನಲ್ಲಿ ದೃಢಪಡಿಸುತ್ತಾರೆ.', 'c.cancelled': 'ಸರಿ, ಏನೂ ಕಳುಹಿಸಲಿಲ್ಲ.',
    'c.outOfStock': 'ಇದು ಈಗ ಸ್ಟಾಕ್‌ನಲ್ಲಿ ಇಲ್ಲ.', 'c.rateLimited': 'ತುಂಬಾ ಪ್ರಯತ್ನಗಳು. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.',
    'c.notice': 'ಇದು ಆರ್ಡರ್ ವಿನಂತಿ, ದೃಢ ಆರ್ಡರ್ ಅಲ್ಲ. ನಿಮ್ಮ ಧ್ವನಿ ಉಳಿಸಲಾಗುವುದಿಲ್ಲ.', 'c.price': 'ಬೆಲೆ', 'c.available': 'ಲಭ್ಯ', 'c.unavailable': 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ',
    'c.ownerVoice': 'ಮಾಲೀಕರ ಧ್ವನಿ ಕೇಳಿ', 'c.orderByVoice': 'ಮಾತಿನಲ್ಲಿ ಆರ್ಡರ್', 'c.anuvaad': 'ಅನುವಾದ', 'c.listening': 'ಕೇಳುತ್ತಿದ್ದೇನೆ…',
    'c.noSpeech': 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಮಾತಿನ ಆರ್ಡರ್ ಇಲ್ಲ. ಕೆಳಗೆ ಬರೆಯಿರಿ.', 'c.typeInstead': 'ಅಥವಾ ಇಲ್ಲಿ ಬರೆಯಿರಿ', 'c.send': 'ಕಳುಹಿಸಿ',
  },
  mr: {
    cameraOn: 'कॅमेरा चालू. "फोटो काढा" म्हणा.', cameraOff: 'कॅमेरा बंद.', captured: 'फोटो काढला. आता सांगा: काय आहे, किंमत आणि किती नग.',
    thinking: 'पाहत आहे…', askPrice: 'किंमत किती?', askQty: 'किती नग आहेत?',
    unclearPrice: 'किंमत स्पष्ट ऐकू आली नाही. फक्त रक्कम सांगा.', unclearQty: 'संख्या स्पष्ट नाही. पूर्ण नग सांगा.',
    readback: '{name}, {price} रुपये, {qty} नग. सेव्ह करू? हो म्हणा.', saved: 'उत्पादन सेव्ह झाले.', cancelled: 'ठीक आहे, सेव्ह केले नाही.',
    noAi: 'AI सूचना नाही; तुमचे शब्दच वर्णन आहेत.', listNone: 'अजून उत्पादने नाहीत.', listSome: '{n} उत्पादने: {names}',
    askSetPrice: '{name} ची किंमत {price} रुपये करू? हो म्हणा.', priceSet: '{name} आता {price} रुपये.',
    askOut: '{name} स्टॉक संपला म्हणून ठेवू? हो म्हणा.', outSet: '{name}: स्टॉक संपला.', notFoundProduct: '"{name}" नावाचे उत्पादन सापडले नाही.',
    shareShop: 'दुकानाची लिंक तयार. WhatsApp बटण दाबा — आपोआप पोस्ट होत नाही.',
    reqNone: 'नवीन ऑर्डर विनंती नाही.', reqSome: '{n} नवीन विनंत्या. पहिली: {name}, {qty} {product}{variant}, {total} रुपये.',
    reqAccepted: 'ऑर्डर तयार; {product} चे {left} नग उरले. ग्राहकाला कळवण्यासाठी WhatsApp बटण दाबा.', badge: '{n} नवीन विनंत्या',
    noCamera: 'कॅमेरा उघडला नाही. ब्राउझरमध्ये परवानगी द्या.', needPhoto: 'आधी "फोटो काढा" म्हणा.',
    'c.greet': 'नमस्कार! {product}, {price} रुपये. काय हवे? रंग आणि किती ते सांगा.', 'c.askColour': 'कोणता रंग? {colours}', 'c.askQty': 'किती हवे?',
    'c.tooMany': 'आत्ता फक्त {n} उरले आहेत. किती हवे?', 'c.askName': 'तुमचे नाव?', 'c.askPhone': 'तुमचा 10 अंकी मोबाईल नंबर?',
    'c.badPhone': 'नंबर स्पष्ट नाही. 10 अंक सांगा.', 'c.confirm': '{qty} {product}{variant}, एकूण {total} रुपये. {name}, {phone}. दुकानाला पाठवू? हो म्हणा.',
    'c.sent': 'तुमची विनंती दुकानाला मिळाली. दुकानदार WhatsApp वर पक्के करतात.', 'c.cancelled': 'ठीक आहे, काही पाठवले नाही.',
    'c.outOfStock': 'हे आत्ता स्टॉकमध्ये नाही.', 'c.rateLimited': 'खूप प्रयत्न झाले. थोड्या वेळाने प्रयत्न करा.',
    'c.notice': 'ही ऑर्डर विनंती आहे, पक्की ऑर्डर नाही. तुमचा आवाज सेव्ह होत नाही.', 'c.price': 'किंमत', 'c.available': 'उपलब्ध', 'c.unavailable': 'स्टॉक संपला',
    'c.ownerVoice': 'दुकानदाराचा आवाज ऐका', 'c.orderByVoice': 'बोलून ऑर्डर करा', 'c.anuvaad': 'भाषांतर', 'c.listening': 'ऐकत आहे…',
    'c.noSpeech': 'या ब्राउझरमध्ये बोलून ऑर्डर होत नाही. खाली लिहा.', 'c.typeInstead': 'किंवा इथे लिहा', 'c.send': 'पाठवा',
  },
};

export const SHOP_TEXT_UNREVIEWED: VoiceAckLang[] = ['kn', 'mr'];

export function shopLang(lang?: string | null): VoiceAckLang {
  const p = String(lang || 'hi').slice(0, 2).toLowerCase();
  return p === 'en' || p === 'kn' || p === 'mr' ? p : 'hi';
}

export function shopText(lang: string | null | undefined, key: ShopTextKey, vars: Record<string, string | number> = {}): string {
  const tpl = T[shopLang(lang)][key] ?? T.hi[key];
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
}

export function allShopTemplates(): Array<{ lang: string; key: string; text: string }> {
  const out: Array<{ lang: string; key: string; text: string }> = [];
  for (const [lang, rows] of Object.entries(T)) for (const [key, text] of Object.entries(rows)) out.push({ lang, key, text });
  return out;
}

/** Colour words as spoken back to the customer, per language. */
export const COLOUR_NAMES: Record<string, Record<VoiceAckLang, string>> = {
  red: { hi: 'laal', en: 'red', kn: 'ಕೆಂಪು', mr: 'लाल' }, blue: { hi: 'neela', en: 'blue', kn: 'ನೀಲಿ', mr: 'निळा' },
  green: { hi: 'hara', en: 'green', kn: 'ಹಸಿರು', mr: 'हिरवा' }, yellow: { hi: 'peela', en: 'yellow', kn: 'ಹಳದಿ', mr: 'पिवळा' },
  black: { hi: 'kaala', en: 'black', kn: 'ಕಪ್ಪು', mr: 'काळा' }, white: { hi: 'safed', en: 'white', kn: 'ಬಿಳಿ', mr: 'पांढरा' },
  pink: { hi: 'gulabi', en: 'pink', kn: 'ಗುಲಾಬಿ', mr: 'गुलाबी' }, orange: { hi: 'narangi', en: 'orange', kn: 'ಕಿತ್ತಳೆ', mr: 'केशरी' },
  purple: { hi: 'baingani', en: 'purple', kn: 'ನೇರಳೆ', mr: 'जांभळा' }, brown: { hi: 'bhura', en: 'brown', kn: 'ಕಂದು', mr: 'तपकिरी' },
  gold: { hi: 'sunehra', en: 'gold', kn: 'ಚಿನ್ನದ', mr: 'सोनेरी' }, silver: { hi: 'chandi', en: 'silver', kn: 'ಬೆಳ್ಳಿ', mr: 'चंदेरी' },
  grey: { hi: 'saleti', en: 'grey', kn: 'ಬೂದು', mr: 'राखाडी' }, cream: { hi: 'cream', en: 'cream', kn: 'ಕ್ರೀಮ್', mr: 'क्रीम' },
};
export function colourName(c: string, lang?: string | null): string {
  return COLOUR_NAMES[c]?.[shopLang(lang)] ?? c;
}
