// shared/qr.ts — "show the QR" / "QR dikhao": shows the scan-to-confirm QR of the latest customer link (read-only).
const SHOW_QR: RegExp[] = [
  /^\s*(please\s+)?(show|open|display)\s+(me\s+)?(the\s+)?(qr|qr code|scan code)(\s+(again|please|code))?\s*[.!?]*\s*$/i,
  /^\s*(qr|qr code|scanner|scan code)\s+(dikhao|dikhaiye|dikha do|kholo|dikhana)\s*[.!?]*\s*$/i,
  /^\s*(the\s+)?qr( code)?\s*[.!?]*\s*$/i,
  /^\s*(क्यूआर|QR)\s*(कोड)?\s*(दिखाओ|दिखाइए|दिखा दो)\s*$/i,
  /^\s*(ಕ್ಯೂಆರ್|QR)\s*(ಕೋಡ್)?\s*(ತೋರಿಸಿ|ತೋರಿಸು)\s*$/i,
];
export function isShowQrCommand(text: string): boolean {
  const t = String(text || '').trim();
  return !!t && t.length <= 40 && SHOW_QR.some((r) => r.test(t));
}
export const QR_TEXT = {
  en: { shown: 'Here is the QR. Ask the customer to scan it and say yes on their phone.', none: 'No customer link yet. Save an order first.', local: 'This server has no public address yet. Run npm run share, then ask again.' },
  hi: { shown: 'Yeh raha QR. Grahak se scan karwaiye aur unke phone par haan bulwaiye.', none: 'Abhi koi grahak link nahi hai. Pehle order save kijiye.', local: 'Is server ka koi public address nahi hai. npm run share chalaiye, phir dobara boliye.' },
};
