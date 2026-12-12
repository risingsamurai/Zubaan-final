// shared/normalize.test.ts
import { describe, it, expect } from 'vitest';
import { normalize, convertDigits, replaceAliases, stripPunctuation } from './normalize';

describe('convertDigits', () => {
  it('converts Devanagari digits to ASCII', () => {
    expect(convertDigits('२०००')).toBe('2000');
    expect(convertDigits('१५००')).toBe('1500');
    expect(convertDigits('₹५००')).toBe('₹500');
  });

  it('converts Kannada digits to ASCII', () => {
    expect(convertDigits('೨೦೦೦')).toBe('2000');
  });

  it('leaves ASCII digits unchanged', () => {
    expect(convertDigits('2000')).toBe('2000');
  });

  it('handles mixed scripts', () => {
    expect(convertDigits('₹२,000')).toBe('₹2,000');
  });
});

describe('replaceAliases', () => {
  it('replaces Devanagari module names', () => {
    expect(replaceAliases('प्रॉमिस लेजर pe jao')).toBe('promise ledger pe jao');
    expect(replaceAliases('फ्यूचरसाइट kholiye')).toBe('futuresight kholiye');
    expect(replaceAliases('चेनमाइंड खोलिए')).toBe('chainmind खोलिए');
  });

  it('replaces Devanagari domain words', () => {
    expect(replaceAliases('एडवांस dedo')).toBe('advance dedo');
    expect(replaceAliases('डिलीवरी kal')).toBe('delivery kal');
    expect(replaceAliases('पेमेंट ho gaya')).toBe('payment ho gaya');
  });
});

describe('stripPunctuation', () => {
  it('removes question marks and periods', () => {
    expect(stripPunctuation('kya kar sakte ho?')).toBe('kya kar sakte ho');
  });

  it('removes Hindi danda', () => {
    expect(stripPunctuation('theek hai।')).toBe('theek hai');
  });

  it('keeps commas inside numbers', () => {
    expect(stripPunctuation('2,000 ka')).toBe('2,000 ka');
  });

  it('removes commas not inside numbers', () => {
    expect(stripPunctuation('Sharma ji, 2000 ka')).toBe('Sharma ji 2000 ka');
  });
});

describe('normalize', () => {
  it('lowercases and trims', () => {
    expect(normalize('  SHARMA JI  ')).toBe('sharma ji');
  });

  it('converts Devanagari digits', () => {
    expect(normalize('₹२०००')).toBe('₹2000');
  });

  it('replaces aliases and normalizes', () => {
    expect(normalize('प्रॉमिस लेजर pe jao')).toBe('promise ledger pe jao');
  });

  it('removes fillers', () => {
    expect(normalize('matlab Sharma ji um 2000 ka')).toBe('sharma ji 2000 ka');
  });

  it('keeps "ji" in names', () => {
    const result = normalize('Sharma ji ka order');
    expect(result).toContain('sharma ji');
  });

  it('handles empty input', () => {
    expect(normalize('')).toBe('');
    expect(normalize('   ')).toBe('');
  });

  it('handles Devanagari input fully', () => {
    const result = normalize('दो हज़ार पाँच सौ');
    expect(result).toBe('दो हज़ार पाँच सौ');
  });
});
