// shared/smartCut.ts — Smart Cut: measurements → a full-size starting pattern → the pieces laid on the real cloth width
// → how much cloth to buy. Every number here is computed by code (no model). Inches in, millimetres out.
// The pattern is a STARTING pattern: the tailor checks it before cutting. Cloth is laid folded lengthwise (selvedge to
// selvedge), the usual way: "on fold" pieces sit against the fold, every other piece is cut as a pair in one go.

export type CutGarment = 'blouse' | 'kurta';
export type CutLang = 'en' | 'hi';
export interface CutMeasures {
  bust: number; waist: number; hip?: number; shoulder: number; length: number; armhole: number;
  sleeveLength: number; sleeveRound: number; frontNeck: number; backNeck: number;
}
export type MeasureKey = keyof CutMeasures;
export const MEASURE_KEYS: MeasureKey[] = ['bust', 'waist', 'hip', 'shoulder', 'length', 'armhole', 'sleeveLength', 'sleeveRound', 'frontNeck', 'backNeck'];
export const MEASURE_NAMES: Record<MeasureKey, { en: string; hi: string }> = {
  bust: { en: 'Bust / chest', hi: 'Chhati' }, waist: { en: 'Waist', hi: 'Kamar' }, hip: { en: 'Hip', hi: 'Hip' },
  shoulder: { en: 'Shoulder', hi: 'Kandha' }, length: { en: 'Length', hi: 'Lambai' }, armhole: { en: 'Armhole', hi: 'Armhole' },
  sleeveLength: { en: 'Sleeve length', hi: 'Baju lambai' }, sleeveRound: { en: 'Sleeve round', hi: 'Baju golai' },
  frontNeck: { en: 'Front neck depth', hi: 'Aage gala' }, backNeck: { en: 'Back neck depth', hi: 'Peeche gala' },
};
/** the garment needs these; anything else is ignored */
export const GARMENT_KEYS: Record<CutGarment, MeasureKey[]> = {
  blouse: ['bust', 'waist', 'shoulder', 'length', 'armhole', 'sleeveLength', 'sleeveRound', 'frontNeck', 'backNeck'],
  kurta: ['bust', 'waist', 'hip', 'shoulder', 'length', 'armhole', 'sleeveLength', 'sleeveRound', 'frontNeck', 'backNeck'],
};
export const CLOTH_WIDTHS = [36, 44, 58] as const;
const IN = 25.4;

/** Typical values scaled from the bust, used only for what the tailor did not say (always marked "assumed"). */
export function defaultMeasures(g: CutGarment, bust = g === 'blouse' ? 34 : 36): CutMeasures {
  const r = (n: number) => Math.round(n * 2) / 2;
  return g === 'blouse'
    ? { bust, waist: r(bust - 4), shoulder: r(bust * 0.41), length: 15, armhole: r(bust * 0.47), sleeveLength: 6, sleeveRound: r(bust * 0.32), frontNeck: 6, backNeck: 7 }
    : { bust, waist: r(bust - 4), hip: r(bust + 2), shoulder: r(bust * 0.4), length: 40, armhole: r(bust * 0.47), sleeveLength: 18, sleeveRound: r(bust * 0.33), frontNeck: 7, backNeck: 3 };
}

export interface CutInput { garment: CutGarment; measures: Partial<CutMeasures>; clothWidth?: number; ratePerMetre?: number | null; usualMetres?: number | null }
/** Missing or impossible values take the default and are listed in `assumed`; nothing is guessed silently. */
export function completeMeasures(g: CutGarment, m: Partial<CutMeasures>): { measures: CutMeasures; assumed: MeasureKey[]; problems: MeasureKey[] } {
  const okBust = typeof m.bust === 'number' && m.bust >= 20 && m.bust <= 60;
  const d = defaultMeasures(g, okBust ? m.bust : undefined);
  const out = { ...d } as CutMeasures; const assumed: MeasureKey[] = []; const problems: MeasureKey[] = [];
  const range: Record<MeasureKey, [number, number]> = {
    bust: [20, 60], waist: [18, 60], hip: [24, 66], shoulder: [9, 22], length: g === 'blouse' ? [10, 24] : [24, 56], armhole: [10, 26],
    sleeveLength: [0, 26], sleeveRound: [7, 22], frontNeck: [1, 12], backNeck: [1, 14],
  };
  for (const k of GARMENT_KEYS[g]) {
    const v = m[k];
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (v >= range[k][0] && v <= range[k][1]) { (out as any)[k] = v; continue; }
      problems.push(k);
    }
    assumed.push(k);
  }
  return { measures: out, assumed, problems };
}

// ── geometry ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type Pt = [number, number];
type EdgeKind = 'fold' | 'neck' | 'shoulder' | 'armhole' | 'side' | 'hem' | 'cap';
const SEAM: Record<EdgeKind, number> = { fold: 0, neck: 0.25, shoulder: 0.5, armhole: 0.5, side: 1, hem: 1, cap: 0.5 }; // inches
interface Seg { to: Pt; c1?: Pt; c2?: Pt; kind: EdgeKind }

function cubic(a: Pt, c1: Pt, c2: Pt, b: Pt, n = 10): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]);
  }
  return out;
}
/** a closed outline from a start point and segments (straight or cubic); each vertex carries the kind of edge leaving it */
function outline(start: Pt, segs: Seg[]): { pts: Pt[]; kinds: EdgeKind[] } {
  const pts: Pt[] = [start]; const kinds: EdgeKind[] = [];
  let cur = start;
  for (const s of segs) {
    const piece = s.c1 ? cubic(cur, s.c1, s.c2 || s.c1, s.to) : [s.to];
    for (const p of piece) { kinds.push(s.kind); pts.push(p); }
    cur = s.to;
  }
  // the last segment returns to the start: drop the duplicate point
  if (Math.hypot(pts[pts.length - 1][0] - start[0], pts[pts.length - 1][1] - start[1]) < 1e-6) { pts.pop(); }
  return { pts, kinds };
}
export function polygonArea(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i]; const [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
/** Offsets every edge outward by its own seam allowance and joins neighbours at their crossing (mitre, capped). */
export function offsetOutline(pts: Pt[], dist: number[]): Pt[] {
  const n = pts.length; const sign = polygonArea(pts) > 0 ? 1 : -1;
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % n]; const dx = q[0] - p[0], dy = q[1] - p[1]; const len = Math.hypot(dx, dy) || 1;
    const nx = (sign * dy) / len, ny = (sign * -dx) / len; const d = dist[i];
    return { p: [p[0] + nx * d, p[1] + ny * d] as Pt, dir: [dx / len, dy / len] as Pt, n: [nx, ny] as Pt, d };
  });
  return pts.map((p, i) => {
    const a = lines[(i - 1 + n) % n], b = lines[i];
    const den = a.dir[0] * b.dir[1] - a.dir[1] * b.dir[0];
    const avg = (): Pt => [p[0] + (a.n[0] * a.d + b.n[0] * b.d) * 0.5, p[1] + (a.n[1] * a.d + b.n[1] * b.d) * 0.5];
    if (Math.abs(den) < 1e-3) return avg();
    const t = ((b.p[0] - a.p[0]) * b.dir[1] - (b.p[1] - a.p[1]) * b.dir[0]) / den;
    const x: Pt = [a.p[0] + a.dir[0] * t, a.p[1] + a.dir[1] * t];
    const cap = 3 * Math.max(a.d, b.d, 0.01);
    return Math.hypot(x[0] - p[0], x[1] - p[1]) > cap ? avg() : x;
  });
}
const toMm = (p: Pt[]): Pt[] => p.map(([x, y]) => [Math.round(x * IN * 10) / 10, Math.round(y * IN * 10) / 10]);
function bbox(p: Pt[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

export interface CutPiece {
  id: 'front' | 'back' | 'sleeve';
  name: { en: string; hi: string };
  /** cut on the fold (one piece, opened) or as a pair from the folded cloth */
  onFold: boolean;
  /** stitch line and cut line, millimetres, shifted so the cut line starts at 0,0 (the fold edge stays at x = 0) */
  stitch: Pt[]; cut: Pt[];
  w: number; h: number; areaMm2: number;
}

function bodyPiece(id: 'front' | 'back', g: CutGarment, m: CutMeasures): CutPiece {
  const blouse = g === 'blouse';
  const nW = blouse ? Math.min(4.5, Math.max(2.5, m.bust / 12 + 0.25)) : Math.min(5, Math.max(3, m.bust / 12 + 0.5));
  const sh = m.shoulder / 2; const slope = blouse ? 0.75 : 1;
  const ad = m.armhole / 2 - 0.5; const chestY = slope + ad;
  const front = id === 'front';
  const nd = Math.max(0.75, front ? m.frontNeck : m.backNeck);
  const chest = m.bust / 4 + (blouse ? (front ? 1 : 0.5) : 1);
  const armIn = front ? 0.45 : 0.3; // the front armhole curves in a little more
  const armhole: Seg = { to: [chest, chestY], c1: [sh - armIn, slope + ad * 0.45], c2: [sh - armIn + 0.2, chestY], kind: 'armhole' };
  let segs: Seg[];
  if (blouse) {
    const L = m.length + (front ? 1 : 0); // a blouse front is cut an inch longer for the bust
    const waist = m.waist / 4 + (front ? 1.5 : 1);
    segs = [{ to: [nW, 0], c1: [nW * 0.55, nd], c2: [nW, nd * 0.45], kind: 'neck' }, { to: [sh, slope], kind: 'shoulder' }, armhole,
      { to: [waist, L], kind: 'side' }, { to: [0, L], kind: 'hem' }, { to: [0, nd], kind: 'fold' }];
  } else {
    const L = m.length; const waistY = Math.min(L - 4, chestY + 7); const hipY = Math.min(L - 1, waistY + 8);
    const waist = m.waist / 4 + 1.5, hip = (m.hip || m.bust + 2) / 4 + 1.5, hem = hip + 1;
    segs = [{ to: [nW, 0], c1: [nW * 0.55, nd], c2: [nW, nd * 0.45], kind: 'neck' }, { to: [sh, slope], kind: 'shoulder' }, armhole,
      { to: [waist, waistY], c1: [chest, chestY + 3], c2: [waist, waistY - 3], kind: 'side' }, { to: [hip, hipY], c1: [waist, waistY + 3], c2: [hip, hipY - 3], kind: 'side' },
      { to: [hem, L], kind: 'side' }, { to: [0, L], kind: 'hem' }, { to: [0, nd], kind: 'fold' }];
  }
  const o = outline([0, nd], segs);
  return finish(id, true, o.pts, o.kinds);
}
function sleevePiece(g: CutGarment, m: CutMeasures): CutPiece {
  const blouse = g === 'blouse';
  const W = m.sleeveRound + (blouse ? 1.5 : 2);
  const ch = m.armhole / 4 + (blouse ? 0.5 : 0.75);
  const L = Math.max(ch + 1, m.sleeveLength);
  const bw = blouse ? W - 1.5 : Math.max(W * 0.65, W - 3 * Math.min(1, m.sleeveLength / 18));
  const side = (W - bw) / 2;
  const segs: Seg[] = [
    { to: [W / 2, 0], c1: [W * 0.18, ch * 0.9], c2: [W * 0.3, 0], kind: 'cap' },
    { to: [W, ch], c1: [W * 0.7, 0], c2: [W * 0.82, ch * 0.9], kind: 'cap' },
    { to: [W - side, L], kind: 'side' }, { to: [side, L], kind: 'hem' }, { to: [0, ch], kind: 'side' },
  ];
  const o = outline([0, ch], segs);
  return finish('sleeve', false, o.pts, o.kinds);
}
const PIECE_NAMES = { front: { en: 'Front', hi: 'Aage ka hissa' }, back: { en: 'Back', hi: 'Peeche ka hissa' }, sleeve: { en: 'Sleeve', hi: 'Baju' } } as const;
function finish(id: CutPiece['id'], onFold: boolean, pts: Pt[], kinds: EdgeKind[]): CutPiece {
  const cutIn = offsetOutline(pts, kinds.map((k) => SEAM[k]));
  // fold pieces keep the fold edge exactly on x = 0
  if (onFold) for (let i = 0; i < cutIn.length; i++) if (Math.abs(pts[i][0]) < 1e-9) cutIn[i] = [0, cutIn[i][1]];
  const stitchMm = toMm(pts), cutMm = toMm(cutIn);
  const b = bbox(cutMm);
  const shift = (p: Pt[]): Pt[] => p.map(([x, y]) => [Math.round((x - (onFold ? 0 : b.x0)) * 10) / 10, Math.round((y - b.y0) * 10) / 10]);
  const cut = shift(cutMm), stitch = shift(stitchMm);
  const bb = bbox(cut);
  return { id, name: { ...PIECE_NAMES[id] }, onFold, stitch, cut, w: Math.round(bb.x1 * 10) / 10, h: Math.round(bb.h * 10) / 10, areaMm2: Math.round(Math.abs(polygonArea(cut))) };
}
export function draftPieces(g: CutGarment, m: CutMeasures): CutPiece[] {
  const out = [bodyPiece('front', g, m), bodyPiece('back', g, m)];
  if (m.sleeveLength > 0) out.push(sleevePiece(g, m));
  return out;
}

// ── layout on the folded cloth (raster, 5 mm cells, bottom-left first) ──────────────────────────────────────────────
const CELL = 5;
const SELVEDGE_MM = 10; // the woven edge is never cut into
export interface Placement { id: CutPiece['id']; x: number; y: number; flip: boolean; w: number; h: number }
export interface Layout { clothWidthIn: number; halfWidthMm: number; usedMm: number; buyCm: number; efficiency: number; placements: Placement[]; fits: boolean }

/** per row of 5 mm, the [first, last] cell the piece covers (conservative: the full span of the row) */
function rowSpans(poly: Pt[], h: number, flip: boolean): Array<[number, number] | null> {
  const rows = Math.ceil(h / CELL); const spans: Array<[number, number] | null> = new Array(rows).fill(null);
  const pts = flip ? poly.map(([x, y]): Pt => [x, h - y]) : poly;
  for (let r = 0; r < rows; r++) {
    let lo = Infinity, hi = -Infinity;
    for (const yy of [r * CELL + 0.01, r * CELL + CELL / 2, (r + 1) * CELL - 0.01]) {
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= yy && y2 >= yy) || (y2 <= yy && y1 >= yy)) {
          const x = y1 === y2 ? Math.min(x1, x2) : x1 + ((yy - y1) / (y2 - y1)) * (x2 - x1);
          const xb = y1 === y2 ? Math.max(x1, x2) : x;
          lo = Math.min(lo, x); hi = Math.max(hi, xb);
        }
      }
    }
    if (lo <= hi) spans[r] = [Math.floor(lo / CELL), Math.max(Math.floor(lo / CELL), Math.ceil(hi / CELL) - 1)];
  }
  return spans;
}
export function layoutPieces(pieces: CutPiece[], clothWidthIn: number): Layout {
  const halfWidthMm = Math.round((clothWidthIn * IN) / 2 - SELVEDGE_MM);
  const cols = Math.floor(halfWidthMm / CELL);
  const occ: Array<Array<[number, number]>> = [];
  const free = (row: number, a: number, b: number) => !(occ[row] || []).some(([p, q]) => a <= q && b >= p);
  const order = [...pieces].sort((a, b) => Number(b.onFold) - Number(a.onFold) || b.areaMm2 - a.areaMm2);
  const placements: Placement[] = []; let fits = true; let usedRows = 0;
  for (const pc of order) {
    let best: { x: number; y: number; flip: boolean; bottom: number; spans: Array<[number, number] | null> } | null = null;
    for (const flip of [false, true]) {
      const spans = rowSpans(pc.cut, pc.h, flip);
      const width = Math.max(...spans.map((s) => (s ? s[1] + 1 : 0)));
      if (width > cols) continue;
      for (let y = 0; y < 2000 && (!best || y < best.y + 1); y++) {
        const xs = pc.onFold ? [0] : Array.from({ length: cols - width + 1 }, (_, i) => i);
        let hit = -1;
        for (const x of xs) {
          if (spans.every((s, r) => !s || free(y + r, x + s[0], x + s[1]))) { hit = x; break; }
        }
        if (hit >= 0) {
          const bottom = y + spans.length;
          if (!best || bottom < best.bottom || (bottom === best.bottom && y < best.y)) best = { x: hit, y, flip, bottom, spans };
          break;
        }
      }
    }
    if (!best) { fits = false; continue; }
    best.spans.forEach((s, r) => { if (s) (occ[best!.y + r] ||= []).push([best!.x + s[0], best!.x + s[1]]); });
    usedRows = Math.max(usedRows, best.bottom);
    placements.push({ id: pc.id, x: best.x * CELL, y: best.y * CELL, flip: best.flip, w: pc.w, h: pc.h });
  }
  const usedMm = usedRows * CELL;
  const buyCm = Math.ceil(usedMm / 50) * 5; // shops cut to 5 cm; never less than the layout needs
  const area = pieces.reduce((s, p) => s + p.areaMm2, 0);
  const efficiency = usedMm ? Math.round((area / (usedMm * halfWidthMm)) * 100) : 0;
  return { clothWidthIn, halfWidthMm, usedMm, buyCm, efficiency, placements, fits };
}

// ── the plan the screen, the voice and the print all use ────────────────────────────────────────────────────────────
export interface CutPlan {
  garment: CutGarment; measures: CutMeasures; assumed: MeasureKey[]; problems: MeasureKey[];
  pieces: CutPiece[]; layout: Layout; byWidth: Array<{ width: number; buyCm: number; efficiency: number }>;
  costRupees: number | null; ratePerMetre: number | null; savedRupees: number | null; usualCm: number | null;
}
export function smartCutPlan(input: CutInput): CutPlan {
  const g: CutGarment = input.garment === 'kurta' ? 'kurta' : 'blouse';
  const { measures, assumed, problems } = completeMeasures(g, input.measures || {});
  const pieces = draftPieces(g, measures);
  const width = CLOTH_WIDTHS.includes(Number(input.clothWidth) as any) || (Number(input.clothWidth) >= 30 && Number(input.clothWidth) <= 72) ? Number(input.clothWidth) : 44;
  const layout = layoutPieces(pieces, width);
  const byWidth = [...new Set([...CLOTH_WIDTHS, width])].sort((a, b) => a - b).map((w) => { const l = w === width ? layout : layoutPieces(pieces, w); return { width: w, buyCm: l.buyCm, efficiency: l.efficiency }; });
  const rate = Number(input.ratePerMetre) > 0 ? Math.round(Number(input.ratePerMetre)) : null;
  // money in whole rupees, by code: metres in cm × rate ÷ 100, rounded once
  const costRupees = rate != null ? Math.round((layout.buyCm * rate) / 100) : null;
  const usualCm = Number(input.usualMetres) > 0 ? Math.round(Number(input.usualMetres) * 100) : null;
  const savedRupees = rate != null && usualCm != null && usualCm > layout.buyCm ? Math.round(((usualCm - layout.buyCm) * rate) / 100) : null;
  return { garment: g, measures, assumed, problems, pieces, layout, byWidth, costRupees, ratePerMetre: rate, savedRupees, usualCm };
}

export const metres = (cm: number) => (cm / 100).toFixed(2);
const GARMENT_NAME = { blouse: { en: 'blouse', hi: 'blouse' }, kurta: { en: 'kurta', hi: 'kurta' } } as const;
/** The one line Zubaan says (and the screen shows) — every figure from the plan. */
export function smartCutLine(p: CutPlan, lang: CutLang): string {
  const m = metres(p.layout.buyCm); const w = p.layout.clothWidthIn;
  const other = p.byWidth.filter((b) => b.width !== w && b.buyCm < p.layout.buyCm).sort((a, b) => a.buyCm - b.buyCm)[0];
  if (lang === 'en') {
    let s = `${GARMENT_NAME[p.garment].en[0].toUpperCase()}${GARMENT_NAME[p.garment].en.slice(1)}: buy ${m} m of ${w}-inch cloth.`;
    if (p.costRupees != null) s += ` Cloth cost ₹${p.costRupees}.`;
    if (p.savedRupees != null) s += ` That is ₹${p.savedRupees} less than ${metres(p.usualCm!)} m.`;
    if (other) s += ` On ${other.width}-inch cloth: ${metres(other.buyCm)} m.`;
    if (p.assumed.length) s += ` I used usual sizes for ${p.assumed.length} measurement${p.assumed.length > 1 ? 's' : ''}; say them to change.`;
    return s;
  }
  let s = `${GARMENT_NAME[p.garment].hi}: ${w} inch ka kapda ${m} meter lijiye.`;
  if (p.costRupees != null) s += ` Kapde ka kharcha ₹${p.costRupees}.`;
  if (p.savedRupees != null) s += ` ${metres(p.usualCm!)} meter se ₹${p.savedRupees} kam.`;
  if (other) s += ` ${other.width} inch kapde par ${metres(other.buyCm)} meter.`;
  if (p.assumed.length) s += ` ${p.assumed.length} naap aam size se liye hain; bolkar badliye.`;
  return s;
}

// ── words → measurements (Hindi Roman, Devanagari, English) ────────────────────────────────────────────────────────
const KEY_WORDS: Array<[RegExp, MeasureKey]> = [
  [/(?:peeche|pichhe|back|पीछे)\s*(?:ka\s*|ki\s*)?(?:gala|neck|गला)/i, 'backNeck'],
  [/(?:aage|front|आगे)\s*(?:ka\s*|ki\s*)?(?:gala|neck|गला)/i, 'frontNeck'],
  [/(?:sleeve|baju|bazu|aasteen|aastin|baanh|बाजू|बाँह)\s*(?:ki\s*|ka\s*)?(?:round|golai|gol|mohri|मोहरी|गोलाई)/i, 'sleeveRound'],
  [/(?:sleeve|baju|bazu|aasteen|aastin|baanh|बाजू|बाँह)\s*(?:ki\s*|ka\s*)?(?:length|lambai|लंबाई)?/i, 'sleeveLength'],
  [/(?:armhole|arm\s*hole|mudda|moonda|आर्महोल)/i, 'armhole'],
  [/(?:bust|chest|chhati|chati|seena|sina|छाती|सीना)/i, 'bust'],
  [/(?:waist|kamar|कमर)/i, 'waist'],
  [/(?:hip|seat|kulha|हिप)/i, 'hip'],
  [/(?:shoulder|kandha|kanda|कंधा)/i, 'shoulder'],
  [/(?:length|lambai|lamba|लंबाई)/i, 'length'],
  [/(?:neck|gala|गला)/i, 'frontNeck'],
];
const DEVA_DIGITS = '०१२३४५६७८९';
export interface ParsedCut { garment?: CutGarment; measures: Partial<CutMeasures>; clothWidth?: number; ratePerMetre?: number; usualMetres?: number }
export function parseCutWords(text: string): ParsedCut {
  let t = String(text || '').replace(/[०-९]/g, (d) => String(DEVA_DIGITS.indexOf(d))).replace(/(\d),(\d)/g, '$1$2');
  const out: ParsedCut = { measures: {} };
  if (/\b(kurta|kurti|kameez)\b|कुर्ता|कुर्ती/i.test(t)) out.garment = 'kurta';
  else if (/\b(blouse|choli)\b|ब्लाउज|चोली/i.test(t)) out.garment = 'blouse';
  const wid = t.match(/(\d{2})\s*(?:inch|inches|in|इंच|"|”)?\s*(?:ka\s*|wide\s*|width\s*)?(?:kapda|kapde|cloth|fabric|panna|arz|कपड़ा|पन्ना)/i) || t.match(/(?:kapda|cloth|fabric|panna|width|arz|कपड़ा|पन्ना)\s*(?:ka\s*|is\s*)?(\d{2})\s*(?:inch|in|इंच)?/i);
  if (wid) { out.clothWidth = Number(wid[1]); t = t.replace(wid[0], ' '); }
  const rate = t.match(/(?:rate|daam|bhav|price|₹)\s*(\d{2,5})|(\d{2,5})\s*(?:rupaye|rupees|rs|₹|रुपये)?\s*(?:per|har|ka|प्रति)?\s*(?:meter|metre|m\b|मीटर)/i);
  if (rate) { out.ratePerMetre = Number(rate[1] || rate[2]); t = t.replace(rate[0], ' '); }
  const usual = t.match(/(?:usually|normally|aam\s*taur|hamesha|roz)\D{0,20}?(\d(?:\.\d{1,2})?)\s*(?:m|meter|metre|मीटर)/i);
  if (usual) { out.usualMetres = Number(usual[1]); t = t.replace(usual[0], ' '); }
  // "<word> <number>" or "<number> <word>": each word takes the nearest number after it
  const re = /(\d+(?:\.\d+)?|\d+\s*½)/g; let mm: RegExpExecArray | null;
  const taken = new Set<MeasureKey>();
  const nums: Array<{ v: number; at: number; end: number }> = [];
  while ((mm = re.exec(t))) nums.push({ v: Number(mm[1].replace(/\s*½/, '.5')), at: mm.index, end: mm.index + mm[0].length });
  let from = 0;
  for (const n of nums) {
    const before = t.slice(from, n.at);
    // every keyword in the words before this number; a match inside a longer one ("peeche gala" ⊃ "gala") is dropped
    const hits: Array<{ at: number; end: number; k: MeasureKey }> = [];
    for (const [rx, k] of KEY_WORDS) {
      const g = new RegExp(rx.source, 'gi'); let m2: RegExpExecArray | null;
      while ((m2 = g.exec(before))) { if (m2[0].trim()) hits.push({ at: m2.index, end: m2.index + m2[0].trimEnd().length, k }); if (!m2[0].length) g.lastIndex++; }
    }
    const kept = hits.filter((h) => !hits.some((o) => o !== h && o.k !== h.k && o.at <= h.at && o.end >= h.end && (o.end - o.at) > (h.end - h.at)));
    const pick = kept.sort((x, y) => y.at - x.at)[0]?.k;
    if (pick && !taken.has(pick)) { out.measures[pick] = n.v; taken.add(pick); from = n.end; }
  }
  return out;
}
