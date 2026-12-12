import { describe, it, expect } from 'vitest';
import { isShowQrCommand } from './qr.js';
describe('show the QR command', () => {
  it('matches the asks, and nothing else', () => {
    for (const s of ['show the QR', 'show QR code', 'QR dikhao', 'qr code dikhao', 'QR', 'क्यूआर दिखाओ', 'QR दिखाओ', 'show me the qr again']) expect(isShowQrCommand(s), s).toBe(true);
    for (const s of ['what are the updates', 'Ravi ka order dikhao', 'qr se payment aaya 500', 'show overdue orders']) expect(isShowQrCommand(s), s).toBe(false);
  });
});
