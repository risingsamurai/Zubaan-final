import { describe, it, expect } from 'vitest';
import { parseDesignWords, cleanDesign, designCanonical, designLines, designLine, designSketchSvg, defaultDesign, designChoices } from './designLock.js';

describe('Design Lock', () => {
  it('reads a spoken design (front and back neck kept apart)', () => {
    const p = parseDesignWords('boat neck, puff sleeves, back mein deep U, dori aur piping');
    expect(p.spec).toMatchObject({ garment: 'blouse', neckFront: 'boat', neckBack: 'deep_u', sleeveStyle: 'puff', dori: true, piping: true });
    const k = parseDesignWords('kurta band gala, poori baju, ghutne tak, side slit, princess cut');
    expect(k.spec).toMatchObject({ garment: 'kurta', neckFront: 'high', sleeve: 'full', length: 'knee', slit: true, princess: true });
    const h = parseDesignWords('कुर्ता गोल गला, तीन चौथाई बाजू, टखने तक');
    expect(h.spec).toMatchObject({ garment: 'kurta', neckFront: 'round', sleeve: 'three_quarter', length: 'ankle' });
    expect(parseDesignWords('V gala, bina baju, peeche keyhole, peeche hook').spec).toMatchObject({ neckFront: 'v', sleeve: 'sleeveless', neckBack: 'keyhole', opening: 'back_hooks' });
  });
  it('a later sentence changes only what it names', () => {
    const first = parseDesignWords('boat neck, puff sleeves, back mein deep U').spec;
    const next = parseDesignWords('full sleeves karo', first);
    expect(next.changed).toEqual(['sleeve']);
    expect(next.spec).toMatchObject({ neckFront: 'boat', neckBack: 'deep_u', sleeve: 'full', sleeveStyle: 'puff' });
    expect(parseDesignWords('dori nahi', { ...first, dori: true }).spec.dori).toBe(false);
  });
  it('anything outside the fixed choices falls back, so every spec can be drawn', () => {
    const c = cleanDesign({ garment: 'blouse', neckFront: '<script>', length: 'ankle', sleeve: 'sleeveless', sleeveStyle: 'puff', dori: 'yes' });
    expect(c).toMatchObject({ neckFront: 'round', length: 'regular', sleeveStyle: 'plain', dori: false });
  });
  it('the canonical text is stable (key order and junk do not change the fingerprint input)', () => {
    const a = parseDesignWords('boat neck, puff sleeves').spec;
    const b = JSON.parse(JSON.stringify(a, Object.keys(a).reverse()));
    expect(designCanonical(a)).toBe(designCanonical({ ...b, extra: 'x' } as any));
    expect(designCanonical(a)).not.toBe(designCanonical({ ...a, neckFront: 'v' }));
  });
  it('lines in four languages, one spoken sentence', () => {
    const s = parseDesignWords('boat neck, puff sleeves, back mein deep U, dori').spec;
    expect(designLines(s, 'en')).toEqual(expect.arrayContaining(['Boat neck', 'Deep U back', 'Short sleeves (puff)', 'Back tie (dori)']));
    expect(designLines(s, 'hi')).toEqual(expect.arrayContaining(['Boat gala', 'Peeche gehra U', 'Peeche dori']));
    // the customer's page in Hindi: Devanagari, same items in the same order
    expect(designLines(s, 'hi', 'deva')).toEqual(expect.arrayContaining(['बोट गला', 'पीछे गहरा यू', 'पीछे डोरी']));
    expect(designLines(s, 'hi', 'deva')).toHaveLength(designLines(s, 'hi').length);
    expect(designLines(s, 'kn').length).toBe(designLines(s, 'mr').length);
    expect(designLine(s, 'en')).toMatch(/approve\?$/);
    expect(designLine(s, 'hi')).toMatch(/bhejoon\?$/);
  });
  it('every choice has a word in every language and script (no blank chip)', () => {
    for (const g of ['blouse', 'kurta'] as const) {
      const ch = designChoices(g);
      for (const [field, values] of Object.entries(ch)) for (const v of values) {
        const spec = cleanDesign({ ...defaultDesign(g), [field]: v, dori: true, piping: true, lining: true, princess: true, slit: true } as any);
        for (const [l, sc] of [['en', 'roman'], ['hi', 'roman'], ['hi', 'deva'], ['kn', 'roman'], ['mr', 'roman']] as const) {
          for (const line of designLines(spec, l, sc)) expect(line && !/undefined/.test(line), `${g} ${field}=${v} ${l}/${sc}: ${line}`).toBe(true);
        }
      }
    }
  });
  it('draws front and back as plain SVG with no outside text inside', () => {
    const s = { ...defaultDesign('blouse'), neckBack: 'deep_u' as const, dori: true };
    const f = designSketchSvg(s, 'front'); const b = designSketchSvg(s, 'back');
    expect(f.startsWith('<svg')).toBe(true);
    expect(f).not.toBe(b);
    expect(b).toContain('circle'); // the dori tassels
    expect(f).not.toMatch(/<text|<script|on\w+=/i);
    const k = designSketchSvg({ ...defaultDesign('kurta'), length: 'ankle' }, 'front');
    expect(Number(k.match(/viewBox="0 0 200 (\d+)"/)![1])).toBeGreaterThan(300);
  });
});
