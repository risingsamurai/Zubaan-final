// server/providers/noteVision.ts — Blindfold Mode: which Indian currency note is in the photo. The model only names the
// value; code checks it is a real denomination. The photo is sent once and dropped: never stored, logged or cached.
import { geminiJson } from './geminiJson.js';

export const NOTE_VALUES = [10, 20, 50, 100, 200, 500, 2000] as const;
export interface NoteRead { denomination: number | null; sure: boolean; withdrawn: boolean; line_en: string; line_hi: string }
const SYSTEM = [
  'You look at one photo held up to a phone camera in a shop in India and say which Indian rupee banknote it shows.',
  'Answer only with JSON. denomination: the note value (10, 20, 50, 100, 200, 500 or 2000), or 0 if there is no Indian banknote or you cannot tell.',
  'sure: true only if the value is clearly visible (numerals, colour and size all agree). Never guess: when in doubt, sure = false.',
].join('\n');
const SCHEMA = { type: 'object', properties: { denomination: { type: 'integer' }, sure: { type: 'boolean' } }, required: ['denomination', 'sure'] };

export function noteLines(value: number | null, sure: boolean): { line_en: string; line_hi: string } {
  if (!value) return { line_en: 'I cannot see a note clearly. Hold it flat, closer, in good light.', line_hi: 'Note saaf nahi dikh raha. Seedha, paas aur roshni mein pakdiye.' };
  if (!sure) return { line_en: `It may be a ₹${value} note, but I am not sure. Turn it over and try again.`, line_hi: `Shaayad ₹${value} ka note hai, par pakka nahi. Palat kar dobara dikhaiye.` };
  if (value === 2000) return { line_en: '₹2000 note. These notes were withdrawn from circulation; check before you accept it.', line_hi: '₹2000 ka note. Yeh note chalan se waapas liye gaye hain; lene se pehle jaanch lijiye.' };
  return { line_en: `₹${value} note.`, line_hi: `₹${value} ka note.` };
}
export async function readNote(buf: Buffer, mime: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; data: NoteRead } | { ok: false; code: string }> {
  const r = await geminiJson<{ denomination: number; sure: boolean }>({
    task: 'lite', system: SYSTEM, schema: SCHEMA, timeoutMs: 20000, maxOutputTokens: 64, maxModels: 2, retryDelaysMs: [800],
    parts: [{ text: 'Which note is this?' }, { inlineData: { mimeType: mime, data: buf.toString('base64') } }],
    validate: (d: any) => !!d && Number.isInteger(d.denomination) && typeof d.sure === 'boolean',
  }, fetchImpl);
  if (!r.ok) return { ok: false, code: r.code };
  const v = (NOTE_VALUES as readonly number[]).includes(r.data.denomination) ? r.data.denomination : null;
  const sure = !!v && r.data.sure;
  return { ok: true, data: { denomination: v, sure, withdrawn: v === 2000, ...noteLines(v, sure) } };
}
