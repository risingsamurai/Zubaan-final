// Awaaz Ka Order: pure code. Mime map, relative dates from the note's received date, totals, questions, payload.
import { describe, it, expect } from 'vitest';
import { voiceNoteMime, resolveWantedBy, noteTotals, noteQuestions, noteToOrderPayload, cleanNoteFields, noteItemText, unitFromWords, isVagueItem, noteText, type NoteState } from './voiceNote.js';

const RECEIVED = '2026-12-09T06:00:00Z'; // Wednesday 9 Dec 2026, 11:30 IST

const state = (raw: any, name: string | null = 'Meena Joshi', candidates: any[] = []): NoteState => ({ fields: cleanNoteFields(raw), customer: { name, candidates } });
const item = (i: string, q: number | null) => ({ item: i, quantity: q, size: null, spec: null, status: 'heard' });

describe('voiceNoteMime', () => {
  it('maps WhatsApp and common audio types', () => {
    expect(voiceNoteMime('PTT-2026.ogg', '')).toBe('audio/ogg');
    expect(voiceNoteMime('note.opus', null)).toBe('audio/ogg');
    expect(voiceNoteMime('a.m4a', 'audio/x-m4a')).toBe('audio/mp4');
    expect(voiceNoteMime('a.MP3', '')).toBe('audio/mpeg');
    expect(voiceNoteMime('a.wav', '')).toBe('audio/wav');
    expect(voiceNoteMime('a.webm', '')).toBe('audio/webm');
    expect(voiceNoteMime('a.aac', '')).toBe('audio/aac');
    expect(voiceNoteMime('blob', 'audio/ogg; codecs=opus')).toBe('audio/ogg');
  });
  it('refuses other files', () => {
    expect(voiceNoteMime('bill.pdf', 'application/pdf')).toBeNull();
    expect(voiceNoteMime('a.txt', 'text/plain')).toBeNull();
  });
});

describe('resolveWantedBy (code, from the received date)', () => {
  it('"Friday tak" → the coming Friday', () => expect(resolveWantedBy('Friday tak', RECEIVED)).toBe('2026-12-11'));
  it('"kal" → the next day', () => expect(resolveWantedBy('kal', RECEIVED)).toBe('2026-12-10'));
  it('"next week" → a date after the received date', () => {
    const d = resolveWantedBy('next week', RECEIVED);
    expect(d).not.toBeNull(); expect(d! > '2026-12-09').toBe(true);
  });
  it('nothing said → null', () => expect(resolveWantedBy('', RECEIVED)).toBeNull());
});

describe('noteTotals (code only)', () => {
  it('each × quantities', () => expect(noteTotals(state({ items: [item('blouse', 2), item('kurta', 1)], price: { value: 600, per: 'each', status: 'heard' } }).fields)).toBe(1800));
  it('total stays', () => expect(noteTotals(state({ items: [item('blouse', 2)], price: { value: 1100, per: 'total', status: 'heard' } }).fields)).toBe(1100));
  it('unknown with one piece → the price', () => expect(noteTotals(state({ items: [item('blouse', 1)], price: { value: 700, per: 'unknown', status: 'heard' } }).fields)).toBe(700));
  it('unknown with 2 pieces → null (asked)', () => expect(noteTotals(state({ items: [item('blouse', 2)], price: { value: 700, per: 'unknown', status: 'heard' } }).fields)).toBeNull());
  it('a price written in words is not a number', () => expect(cleanNoteFields({ price: { value: 'six hundred', per: 'each', status: 'heard' } }).price.value).toBeNull());
});

describe('noteQuestions', () => {
  it('missing customer, item and price, in order', () => {
    expect(noteQuestions(state({}, null)).map((q) => q.field)).toEqual(['customer', 'item', 'price']);
  });
  it('two close candidates → pick question', () => {
    expect(noteQuestions(state({ items: [item('blouse', 1)], price: { value: 700, per: 'each', status: 'heard' } }, null, [{ name: 'A', ref_id: 1 }, { name: 'B', ref_id: 2 }]))[0].key).toBe('qCustomerPick');
  });
  it('unclear unit → unit question; unresolved date → date question', () => {
    const s = state({ items: [item('blouse', 2)], price: { value: 700, per: 'unknown', status: 'heard' }, wanted_by_text: { value: 'jab ho jaye', status: 'heard' } });
    expect(noteQuestions(s).map((q) => q.field)).toEqual(['unit', 'date']);
  });
});

describe('noteToOrderPayload', () => {
  it('builds the item text and the totals by code', () => {
    const s = state({ items: [{ item: 'blouse', quantity: 2, size: '38', spec: 'blue', status: 'heard' }], price: { value: 600, per: 'each', status: 'heard' } });
    expect(noteItemText(s.fields)).toBe('2 blouse (blue, size 38)');
    expect(noteToOrderPayload(s)).toEqual({ customer_name: 'Meena Joshi', item: '2 blouse (blue, size 38)', total_amount: 1200, advance_paid: 0, balance: 1200, delivery_date: null });
  });
  it('null while a question remains', () => expect(noteToOrderPayload(state({ items: [item('blouse', 2)] }))).toBeNull());
});

describe('words', () => {
  it('each / total', () => { expect(unitFromWords('ek piece ka')).toBe('each'); expect(unitFromWords('total hai')).toBe('total'); expect(unitFromWords('haan')).toBeNull(); });
  it('vague items', () => { expect(isVagueItem('wahi blue wala')).toBe(true); expect(isVagueItem('same as last time')).toBe(true); expect(isVagueItem('silk blouse')).toBe(false); });
  it('no banned words in the lines', () => {
    for (const l of ['en', 'hi']) for (const k of ['qCustomer', 'duplicate', 'noModel', 'tooBig', 'pickFile'] as const) expect(noteText(l, k)).not.toMatch(/\b(will|proof|guaranteed|verified)\b/i);
  });
});
