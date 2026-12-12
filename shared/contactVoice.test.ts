import { describe, it, expect } from 'vitest';
import { parseContactVoice, phoneFromSpeech, contactReadback, SHOP_TYPE_PHRASE } from './contactVoice.js';

describe('contacts by voice', () => {
  it('add: name, role and a 10-digit number read by code', () => {
    expect(parseContactVoice('Raju supplier 98765 43210 contact jodo')).toEqual({ kind: 'add', name: 'Raju', phone: '9876543210', role: 'supplier' });
    expect(parseContactVoice('add contact Meena karigar +91 98765 43210')).toEqual({ kind: 'add', name: 'Meena', phone: '9876543210', role: 'karigar' });
    expect(parseContactVoice('naya contact Sharma ji ka number 09876543210')).toMatchObject({ kind: 'add', phone: '9876543210', role: 'other' });
  });
  it('add without a full number is not guessed', () => {
    expect(parseContactVoice('Raju contact jodo 98765')).toBeNull();
    expect(phoneFromSpeech('१२३४५ ६७८९०')).toBe('1234567890');
  });
  it('remove by name', () => {
    expect(parseContactVoice('Raju ka contact hatao')).toEqual({ kind: 'remove', name: 'Raju' });
    expect(parseContactVoice('remove contact Meena')).toEqual({ kind: 'remove', name: 'Meena' });
  });
  it('other speech is not a contact command; the read-back asks first', () => {
    expect(parseContactVoice('Raju ka order dikhao')).toBeNull();
    expect(contactReadback({ kind: 'add', name: 'Raju', phone: '9876543210', role: 'supplier' })).toBe('Raju, supplier, 98765 43210. Contact save karoon? Haan boliye.');
    expect(SHOP_TYPE_PHRASE.test('likho')).toBe(true);
    expect(SHOP_TYPE_PHRASE.test('likho mera order')).toBe(false);
  });
});
