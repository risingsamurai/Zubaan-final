import { describe, it, expect } from 'vitest';
import { smartCutPlan, smartCutLine, parseCutWords, completeMeasures, draftPieces, layoutPieces, polygonArea, defaultMeasures } from './smartCut.js';

const BLOUSE = { bust: 34, waist: 30, shoulder: 14, length: 15, armhole: 16, sleeveLength: 6, sleeveRound: 11, frontNeck: 6, backNeck: 7 };
describe('Smart Cut', () => {
  it('drafts front, back and sleeve with the cut line outside the stitch line', () => {
    const p = draftPieces('blouse', BLOUSE as any);
    expect(p.map((x) => x.id)).toEqual(['front', 'back', 'sleeve']);
    for (const pc of p) {
      expect(Math.abs(polygonArea(pc.cut))).toBeGreaterThan(Math.abs(polygonArea(pc.stitch)));
      expect(Math.min(...pc.cut.map((q) => q[0]))).toBeGreaterThanOrEqual(0);
      expect(Math.min(...pc.cut.map((q) => q[1]))).toBeGreaterThanOrEqual(0);
    }
    // the front is cut on the fold: its fold edge stays on x = 0, and it is wider than a quarter of the bust (inches → mm)
    const front = p[0];
    expect(front.onFold).toBe(true);
    expect(front.cut.filter((q) => q[0] === 0).length).toBeGreaterThanOrEqual(2);
    expect(front.w).toBeGreaterThan((34 / 4) * 25.4);
    expect(p[2].onFold).toBe(false);
  });
  it('lays the pieces on folded cloth without overlap and inside the width', () => {
    const plan = smartCutPlan({ garment: 'blouse', measures: BLOUSE, clothWidth: 44 });
    const L = plan.layout;
    expect(L.fits).toBe(true);
    for (const a of L.placements) expect(a.x + a.w).toBeLessThanOrEqual(L.halfWidthMm + 5);
    for (let i = 0; i < L.placements.length; i++) for (let j = i + 1; j < L.placements.length; j++) {
      const a = L.placements[i], b = L.placements[j];
      const overlap = a.x < b.x + b.w - 5 && b.x < a.x + a.w - 5 && a.y < b.y + b.h - 5 && b.y < a.y + a.h - 5;
      // boxes may touch where shapes nest; the raster check guarantees the shapes themselves never overlap
      if (overlap) expect(a.id === 'sleeve' || b.id === 'sleeve').toBe(true);
    }
    expect(L.usedMm).toBeGreaterThanOrEqual(Math.max(...L.placements.map((q) => q.y + q.h)) - 5);
    expect(L.buyCm * 10).toBeGreaterThanOrEqual(L.usedMm);
    expect(L.buyCm % 5).toBe(0);
    expect(L.buyCm).toBeGreaterThanOrEqual(70);
    expect(L.buyCm).toBeLessThanOrEqual(130);
  });
  it('wider cloth never needs more, and money is metres × rate by code', () => {
    const plan = smartCutPlan({ garment: 'blouse', measures: BLOUSE, clothWidth: 44, ratePerMetre: 220, usualMetres: 1.5 });
    const w = Object.fromEntries(plan.byWidth.map((b) => [b.width, b.buyCm]));
    expect(w[58]).toBeLessThanOrEqual(w[44]);
    expect(w[44]).toBeLessThanOrEqual(w[36]);
    expect(plan.costRupees).toBe(Math.round((plan.layout.buyCm * 220) / 100));
    expect(plan.savedRupees).toBe(Math.round(((150 - plan.layout.buyCm) * 220) / 100));
  });
  it('a kurta needs more cloth than a blouse; missing sizes are marked assumed', () => {
    const k = smartCutPlan({ garment: 'kurta', measures: { bust: 36 }, clothWidth: 44 });
    const b = smartCutPlan({ garment: 'blouse', measures: { bust: 36 }, clothWidth: 44 });
    expect(k.layout.buyCm).toBeGreaterThan(b.layout.buyCm);
    expect(k.assumed).toContain('hip');
    expect(k.assumed).not.toContain('bust');
    const c = completeMeasures('blouse', { bust: 34, waist: 300 });
    expect(c.problems).toEqual(['waist']);
    expect(c.measures.waist).toBe(defaultMeasures('blouse', 34).waist);
  });
  it('says one line with the figures, in English and Hindi', () => {
    const plan = smartCutPlan({ garment: 'blouse', measures: BLOUSE, clothWidth: 44, ratePerMetre: 220 });
    const m = (plan.layout.buyCm / 100).toFixed(2);
    expect(smartCutLine(plan, 'en')).toContain(`buy ${m} m of 44-inch cloth`);
    expect(smartCutLine(plan, 'en')).toContain(`₹${plan.costRupees}`);
    expect(smartCutLine(plan, 'hi')).toContain(`${m} meter`);
    expect(smartCutLine(plan, 'hi')).not.toMatch(/\b(buy|cloth|cost)\b/);
  });
  it('reads measurements from Hindi, English and Devanagari words', () => {
    const a = parseCutWords('blouse, chhati 34, kamar 30, kandha 14, lambai 15, baju 6, baju golai 11, armhole 16, aage gala 6, peeche gala 7, 44 inch kapda, rate 220');
    expect(a).toMatchObject({ garment: 'blouse', clothWidth: 44, ratePerMetre: 220, measures: { bust: 34, waist: 30, shoulder: 14, length: 15, sleeveLength: 6, sleeveRound: 11, armhole: 16, frontNeck: 6, backNeck: 7 } });
    const b = parseCutWords('kurta bust 36 waist 32 hip 38 length 40 sleeve length 18 back neck 3 cloth 58 inch');
    expect(b).toMatchObject({ garment: 'kurta', clothWidth: 58, measures: { bust: 36, waist: 32, hip: 38, length: 40, sleeveLength: 18, backNeck: 3 } });
    expect(parseCutWords('ब्लाउज छाती ३४ कमर ३०').measures).toMatchObject({ bust: 34, waist: 30 });
  });
  it('a layout is the same every time (code, not chance)', () => {
    const p = draftPieces('kurta', defaultMeasures('kurta'));
    expect(layoutPieces(p, 44)).toEqual(layoutPieces(p, 44));
  });
});
