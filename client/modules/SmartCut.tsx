// client/modules/SmartCut.tsx — Smart Cut: the tailor says the measurements; code drafts the pattern pieces, lays them on
// the folded cloth, says how much cloth to buy (and what it costs), and prints the pattern at full size on A4 sheets
// (with a 5 cm test square to check the printer did not scale it). Every figure comes from shared/smartCut.ts.
// Nothing is saved: this page only works out and prints.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  smartCutPlan, smartCutLine, parseCutWords, metres, GARMENT_KEYS, MEASURE_NAMES, CLOTH_WIDTHS,
  type CutGarment, type CutMeasures, type CutInput, type CutPiece, type CutPlan, type MeasureKey, type Pt,
} from '@zubaan/shared';
import { PageHead, Chip } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { pick, appLang2 } from '../voice/accessState';

/** App drops the plan input here (voice "blouse, bust 36 …") before opening the page; the page picks it up. */
export const SMART_CUT_EVENT = 'zubaan:smart-cut';
export const smartCutInbox: { input: CutInput | null } = { input: null };

const A4 = { w: 190, h: 277 }; // printable area of an A4 sheet at 10 mm margins, in mm
const PIECE_TONE: Record<CutPiece['id'], string> = { front: '#5eead4', back: '#a5b4fc', sleeve: '#fcd34d' };
const path = (pts: Pt[], close = true) => `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
const flipY = (pts: Pt[], h: number): Pt[] => pts.map(([x, y]) => [x, h - y]);

export const SmartCut: React.FC<{ speak: (line: string) => Promise<void> }> = ({ speak }) => {
  const [garment, setGarment] = useState<CutGarment>('blouse');
  const [measures, setMeasures] = useState<Partial<CutMeasures>>({});
  const [width, setWidth] = useState<number>(44);
  const [rate, setRate] = useState<string>('');
  const [usual, setUsual] = useState<number | null>(null);
  const [words, setWords] = useState('');
  const [view, setView] = useState<'pattern' | 'layout' | 'print'>('pattern');
  const [msg, setMsg] = useState('');
  const L = appLang2();

  const apply = useCallback((inp: Partial<CutInput> & { measures?: Partial<CutMeasures> }, replace = false) => {
    if (inp.garment) setGarment(inp.garment);
    if (inp.measures) setMeasures((m) => ({ ...(replace ? {} : m), ...inp.measures }));
    if (inp.clothWidth) setWidth(Number(inp.clothWidth));
    if (inp.ratePerMetre) setRate(String(inp.ratePerMetre));
    if (inp.usualMetres) setUsual(Number(inp.usualMetres));
  }, []);
  // voice: the plan input from the smart_cut tool (same figures the voice line used)
  useEffect(() => {
    const take = () => { if (smartCutInbox.input) { const i = smartCutInbox.input; smartCutInbox.input = null; apply(i, true); } };
    take();
    window.addEventListener(SMART_CUT_EVENT, take);
    return () => window.removeEventListener(SMART_CUT_EVENT, take);
  }, [apply]);

  const plan: CutPlan = useMemo(() => smartCutPlan({ garment, measures, clothWidth: width, ratePerMetre: Number(rate) || null, usualMetres: usual }), [garment, measures, width, rate, usual]);
  const line = smartCutLine(plan, L);

  const applyWords = () => {
    const p = parseCutWords(words);
    const n = Object.keys(p.measures).length;
    if (!n && !p.garment && !p.clothWidth && !p.ratePerMetre) { setMsg(pick('No measurement found. Say it like "bust 36, length 15".', 'Koi naap nahi mila. Aise boliye: "chhati 36, lambai 15".')); return; }
    apply(p);
    setWords('');
    setMsg(pick(`${n} measurement${n === 1 ? '' : 's'} used.`, `${n} naap lagaye.`));
  };
  const setOne = (k: MeasureKey, v: string) => {
    const n = Number(v);
    setMeasures((m) => { const next = { ...m }; if (v === '' || !Number.isFinite(n)) delete next[k]; else next[k] = n; return next; });
  };

  // print: the tiles are drawn in a portal; the print CSS shows only them, at true size
  const [printing, setPrinting] = useState(false);
  const doPrint = () => {
    setPrinting(true);
    document.body.classList.add('zb-print-cut');
    const done = () => { document.body.classList.remove('zb-print-cut'); setPrinting(false); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { try { window.print(); } catch { /* */ } setTimeout(done, 1500); }, 80);
  };
  const sheet = useMemo(() => printSheet(plan), [plan]);

  const keys = GARMENT_KEYS[garment];
  const maxBuy = Math.max(...plan.byWidth.map((b) => b.buyCm));
  return (
    <div className="zb-page sc-page" data-voice="smart-cut-screen" data-testid="smart-cut">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="scissors" size={20} />Smart Cut</span>}
        sub={pick('Say the measurements: a full-size paper pattern, the pieces laid on the cloth, and how much cloth to buy.', 'Naap boliye: poore size ka kaagaz pattern, kapde par tukde, aur kitna kapda lena hai.')}
        actions={<>
          <button type="button" className="zb-btn" data-voice="cut-listen" data-testid="cut-listen" onClick={() => void speak(line)}><Icon name="volume" size={14} className="mr-1 inline" />{pick('Listen', 'Sunao')}</button>
          <button type="button" className="zb-btn zb-btn-primary" data-voice="cut-print" data-testid="cut-print" onClick={doPrint}><Icon name="printer" size={14} className="mr-1 inline" />{pick(`Print full size (${sheet.cols * sheet.rows} A4)`, `Poore naap ka print (${sheet.cols * sheet.rows} A4)`)}</button>
        </>}
      />

      <div className="sc-top">
        <div className="sc-buy" data-testid="cut-buy">
          <span className="sc-buy-label">{pick('Buy', 'Lijiye')}</span>
          <span className="sc-buy-big">{metres(plan.layout.buyCm)}<small> m</small></span>
          <span className="sc-buy-of">{pick(`of ${width}-inch cloth`, `${width} inch kapda`)}</span>
          {plan.costRupees != null && <span className="sc-buy-cost" data-testid="cut-cost">₹{plan.costRupees.toLocaleString('en-IN')}</span>}
          {plan.savedRupees != null && <Chip tone="ok">{pick(`₹${plan.savedRupees} less than ${metres(plan.usualCm!)} m`, `${metres(plan.usualCm!)} m se ₹${plan.savedRupees} kam`)}</Chip>}
          {!plan.layout.fits && <Chip tone="bad">{pick('A piece is wider than this cloth', 'Ek tukda is kapde se chauda hai')}</Chip>}
        </div>
        <div className="sc-widths" role="group" aria-label={pick('Cloth width', 'Kapde ki chaudai')}>
          {CLOTH_WIDTHS.map((w) => {
            const b = plan.byWidth.find((x) => x.width === w);
            return (
              <button key={w} type="button" data-voice={`cut-width-${w}`} data-testid={`cut-width-${w}`} aria-pressed={width === w} onClick={() => setWidth(w)} className={`sc-wbtn ${width === w ? 'sc-wbtn-on' : ''}`}>
                <span className="sc-wbar" style={{ height: `${b ? Math.max(18, (b.buyCm / maxBuy) * 56) : 18}px` }} />
                <span className="sc-wnum">{b ? metres(b.buyCm) : '–'} m</span>
                <span className="sc-wlabel">{w}"</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="sc-line" data-testid="cut-line">{line}</p>

      <div className="zb-split sc-split">
        <div className="zb-card">
          <div className="zb-filters" role="tablist">
            {(['blouse', 'kurta'] as CutGarment[]).map((g) => (
              <button key={g} type="button" role="tab" aria-selected={garment === g} className="zb-filter" data-voice={`cut-garment-${g}`} data-testid={`cut-garment-${g}`} onClick={() => setGarment(g)}>
                {g === 'blouse' ? pick('Blouse', 'Blouse') : pick('Kurta', 'Kurta')}
              </button>
            ))}
          </div>
          <div className="sc-say">
            <input data-voice="cut-words" data-testid="cut-words" className="sc-input" value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') applyWords(); }}
              placeholder={pick('e.g. bust 36, waist 32, length 15, 44 inch cloth', 'jaise: chhati 36, kamar 32, lambai 15, 44 inch kapda')} aria-label={pick('Say or type the measurements', 'Naap boliye ya likhiye')} />
            <button type="button" className="zb-btn" data-voice="cut-apply" data-testid="cut-apply" onClick={applyWords}>{pick('Use', 'Lagao')}</button>
          </div>
          {msg && <p className="zb-sub" data-testid="cut-msg">{msg}</p>}
          <div className="sc-grid">
            {keys.map((k) => {
              const assumed = plan.assumed.includes(k); const bad = plan.problems.includes(k);
              return (
                <label key={k} className={`sc-field ${bad ? 'sc-field-bad' : ''}`}>
                  <span>{MEASURE_NAMES[k][L]}{assumed && <em className="sc-assumed">{pick('usual', 'aam')}</em>}</span>
                  <input data-voice={`cut-m-${k}`} data-testid={`cut-m-${k}`} type="number" inputMode="decimal" step="0.25" min="0" className="sc-input sc-num"
                    value={measures[k] ?? ''} placeholder={String(plan.measures[k])} onChange={(e) => setOne(k, e.target.value)} aria-label={MEASURE_NAMES[k][L]} />
                </label>
              );
            })}
            <label className="sc-field">
              <span>{pick('Rate ₹ / metre', 'Rate ₹ / meter')}</span>
              <input data-voice="cut-rate" data-testid="cut-rate" type="number" inputMode="numeric" min="0" className="sc-input sc-num" value={rate} placeholder="–" onChange={(e) => setRate(e.target.value)} aria-label={pick('Cloth rate per metre', 'Kapde ka rate')} />
            </label>
          </div>
          <p className="zb-sub">{pick('Inches. Empty boxes use usual sizes (marked "usual"), worked out from the bust.', 'Inch mein. Khaali dabbe aam size lete hain ("aam" likha), chhati se nikaale.')}</p>
        </div>

        <div className="zb-card sc-view">
          <div className="zb-filters" role="tablist">
            {([['pattern', pick('Pattern pieces', 'Pattern')], ['layout', pick('On the cloth', 'Kapde par')], ['print', pick('Print pages', 'Print pages')]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={view === id} className="zb-filter" data-voice={`cut-view-${id}`} data-testid={`cut-view-${id}`} onClick={() => setView(id)}>{label}</button>
            ))}
          </div>
          {view === 'pattern' && <PatternView plan={plan} L={L} />}
          {view === 'layout' && <LayoutView plan={plan} L={L} />}
          {view === 'print' && <PrintPreview sheet={sheet} plan={plan} L={L} onPrint={doPrint} />}
        </div>
      </div>
      {printing && typeof document !== 'undefined' && createPortal(<PrintSheets sheet={sheet} plan={plan} L={L} />, document.body)}
    </div>
  );
};

const PatternView: React.FC<{ plan: CutPlan; L: 'en' | 'hi' }> = ({ plan, L }) => {
  const gap = 40; let x = 0;
  const placed = plan.pieces.map((p) => { const at = x; x += p.w + gap; return { p, at }; });
  const W = Math.max(1, x - gap); const H = Math.max(...plan.pieces.map((p) => p.h));
  return (
    <figure className="sc-fig" data-testid="cut-pattern">
      <svg viewBox={`-20 -30 ${W + 40} ${H + 60}`} className="sc-svg" role="img" aria-label={pick('Pattern pieces', 'Pattern ke tukde')}>
        {placed.map(({ p, at }) => (
          <g key={p.id} transform={`translate(${at} 0)`}>
            <path d={path(p.cut)} fill={`${PIECE_TONE[p.id]}1f`} stroke={PIECE_TONE[p.id]} strokeWidth={2.2} />
            <path d={path(p.stitch)} fill="none" stroke={PIECE_TONE[p.id]} strokeWidth={1.2} strokeDasharray="6 5" opacity={0.85} />
            {p.onFold && <line x1={0} y1={0} x2={0} y2={p.h} stroke="#f472b6" strokeWidth={3} strokeDasharray="14 6" />}
            <line x1={p.w / 2} y1={p.h * 0.3} x2={p.w / 2} y2={p.h * 0.75} stroke="#e5e7eb" strokeWidth={1.2} markerStart="url(#sc-arr)" markerEnd="url(#sc-arr)" />
            <text x={p.w / 2} y={p.h * 0.52} textAnchor="middle" className="sc-svg-t" fontSize={Math.max(16, p.w / 9)}>{p.name[L]}</text>
            <text x={p.w / 2} y={p.h * 0.52 + Math.max(18, p.w / 8)} textAnchor="middle" className="sc-svg-s" fontSize={Math.max(12, p.w / 13)}>
              {p.onFold ? pick('on the fold', 'tah par') : pick('cut 2', '2 kaatiye')}
            </text>
            <text x={p.w / 2} y={-10} textAnchor="middle" className="sc-svg-s" fontSize={14}>{Math.round(p.w / 10)} × {Math.round(p.h / 10)} cm</text>
          </g>
        ))}
        <defs><marker id="sc-arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#e5e7eb" /></marker></defs>
      </svg>
      <figcaption className="sc-legend">
        <span><i className="sc-key sc-key-cut" />{pick('cut line', 'kaatne ki line')}</span>
        <span><i className="sc-key sc-key-stitch" />{pick('stitch line', 'silai ki line')}</span>
        <span><i className="sc-key sc-key-fold" />{pick('cloth fold', 'kapde ki tah')}</span>
        <span>↕ {pick('grain', 'dhaaga')}</span>
      </figcaption>
    </figure>
  );
};

const LayoutView: React.FC<{ plan: CutPlan; L: 'en' | 'hi' }> = ({ plan, L }) => {
  const lay = plan.layout; const H = Math.max(lay.usedMm, lay.buyCm * 10); const W = lay.halfWidthMm + 10;
  const byId = new Map(plan.pieces.map((p) => [p.id, p]));
  const ticks = Array.from({ length: Math.floor(H / 100) + 1 }, (_, i) => i * 100);
  return (
    <figure className="sc-fig" data-testid="cut-layout">
      <svg viewBox={`-70 -40 ${W + 120} ${H + 80}`} className="sc-svg sc-svg-layout" role="img" aria-label={pick('Pieces on the folded cloth', 'Tah kiye kapde par tukde')}>
        <rect x={0} y={0} width={W} height={lay.buyCm * 10} fill="#1f2937" stroke="#374151" />
        <rect x={lay.halfWidthMm} y={0} width={10} height={lay.buyCm * 10} fill="#4b5563" />
        <line x1={0} y1={0} x2={0} y2={lay.buyCm * 10} stroke="#f472b6" strokeWidth={4} strokeDasharray="16 8" />
        {lay.placements.map((pl) => {
          const p = byId.get(pl.id)!; const pts = pl.flip ? flipY(p.cut, p.h) : p.cut;
          return (
            <g key={pl.id} transform={`translate(${pl.x} ${pl.y})`}>
              <path d={path(pts)} fill={`${PIECE_TONE[p.id]}33`} stroke={PIECE_TONE[p.id]} strokeWidth={2.5} />
              <text x={p.w / 2} y={p.h / 2} textAnchor="middle" className="sc-svg-t" fontSize={Math.max(18, Math.min(34, p.w / 7))}>{p.name[L]}</text>
            </g>
          );
        })}
        <line x1={-20} y1={lay.buyCm * 10} x2={W + 20} y2={lay.buyCm * 10} stroke="#fb923c" strokeWidth={3} />
        <text x={W + 24} y={lay.buyCm * 10 + 6} className="sc-svg-cut" fontSize={22}>✂ {metres(lay.buyCm)} m</text>
        {ticks.map((t) => <g key={t}><line x1={-14} y1={t} x2={0} y2={t} stroke="#6b7280" /><text x={-18} y={t + 5} textAnchor="end" className="sc-svg-s" fontSize={16}>{t / 10}</text></g>)}
        <text x={0} y={-14} className="sc-svg-s" fontSize={16}>{pick('fold', 'tah')}</text>
        <text x={lay.halfWidthMm} y={-14} textAnchor="end" className="sc-svg-s" fontSize={16}>{pick('selvedge', 'kinara')} ({lay.clothWidthIn}" ÷ 2)</text>
      </svg>
      <figcaption className="sc-legend">
        <span>{pick('Cloth folded lengthwise; front and back sit on the fold, the sleeve gives a pair.', 'Kapda lambai mein tah; aage-peeche tah par, baju ka joda banta hai.')}</span>
        <span className="z-num">cm</span>
      </figcaption>
    </figure>
  );
};

// ── full-size print: the pieces in a row (mm), cut into A4 tiles; tile A1 holds the title and the 5 cm test square ──
interface Sheet { pieces: Array<{ p: CutPiece; x: number; y: number }>; W: number; H: number; cols: number; rows: number }
function printSheet(plan: CutPlan): Sheet {
  const top = 70; const gap = 15; let x = 10;
  const pieces = plan.pieces.map((p) => { const at = { p, x, y: top }; x += p.w + gap; return at; });
  const W = x - gap + 10; const H = top + Math.max(...plan.pieces.map((p) => p.h)) + 15;
  return { pieces, W, H, cols: Math.max(1, Math.ceil(W / A4.w)), rows: Math.max(1, Math.ceil(H / A4.h)) };
}
const tileName = (c: number, r: number) => `${String.fromCharCode(65 + r)}${c + 1}`;

const SheetArt: React.FC<{ sheet: Sheet; plan: CutPlan; L: 'en' | 'hi' }> = ({ sheet, plan, L }) => (
  <>
    {sheet.pieces.map(({ p, x, y }) => (
      <g key={p.id} transform={`translate(${x} ${y})`}>
        <path d={path(p.cut)} fill="none" stroke="#000" strokeWidth={0.6} />
        <path d={path(p.stitch)} fill="none" stroke="#444" strokeWidth={0.3} strokeDasharray="3 2" />
        {p.onFold && <><line x1={0} y1={0} x2={0} y2={p.h} stroke="#000" strokeWidth={1.2} strokeDasharray="8 3" /><text x={3} y={p.h / 2} fontSize={4} transform={`rotate(-90 3 ${p.h / 2})`} textAnchor="middle">{pick('PLACE ON FOLD', 'TAH PAR RAKHIYE')}</text></>}
        <line x1={p.w / 2} y1={p.h * 0.25} x2={p.w / 2} y2={p.h * 0.75} stroke="#000" strokeWidth={0.4} />
        <path d={`M${p.w / 2 - 2},${p.h * 0.25 + 4}L${p.w / 2},${p.h * 0.25}L${p.w / 2 + 2},${p.h * 0.25 + 4}M${p.w / 2 - 2},${p.h * 0.75 - 4}L${p.w / 2},${p.h * 0.75}L${p.w / 2 + 2},${p.h * 0.75 - 4}`} fill="none" stroke="#000" strokeWidth={0.4} />
        <text x={p.w / 2 + 3} y={p.h * 0.45} fontSize={6} fontWeight={700}>{p.name[L]}</text>
        <text x={p.w / 2 + 3} y={p.h * 0.45 + 7} fontSize={4}>{p.onFold ? pick('cut 1 on the fold', '1 tah par kaatiye') : pick('cut 2 (a pair)', '2 kaatiye (joda)')}</text>
        <text x={p.w / 2 + 3} y={p.h * 0.45 + 13} fontSize={3.4}>{pick('solid = cut · dashed = stitch', 'seedhi = kaato · tooti = silai')}</text>
      </g>
    ))}
    <g transform="translate(10 12)">
      <text x={0} y={6} fontSize={7} fontWeight={700}>Smart Cut · {plan.garment === 'blouse' ? 'Blouse' : 'Kurta'} · {pick('bust', 'chhati')} {plan.measures.bust}"</text>
      <text x={0} y={13} fontSize={4}>{pick(`Buy ${metres(plan.layout.buyCm)} m of ${plan.layout.clothWidthIn}-inch cloth. Print at 100% ("Actual size"), not "Fit to page".`, `${plan.layout.clothWidthIn} inch ka ${metres(plan.layout.buyCm)} m kapda. 100% ("Actual size") par print kijiye, "Fit to page" nahi.`)}</text>
      <rect x={0} y={18} width={50} height={50} fill="none" stroke="#000" strokeWidth={0.5} />
      <text x={25} y={44} fontSize={4} textAnchor="middle">5 cm × 5 cm</text>
      <text x={56} y={30} fontSize={3.6}>{pick('Measure this square with a scale.', 'Is chaukor ko scale se naapiye.')}</text>
      <text x={56} y={36} fontSize={3.6}>{pick('Exactly 5 cm: the pattern is full size.', 'Theek 5 cm: pattern poore naap ka hai.')}</text>
      <text x={56} y={42} fontSize={3.6}>{pick('Join the sheets: A1 B1 … by the corner marks.', 'Kone ke nishaan se pages jodiye: A1 B1 …')}</text>
    </g>
  </>
);

const PrintSheets: React.FC<{ sheet: Sheet; plan: CutPlan; L: 'en' | 'hi' }> = ({ sheet, plan, L }) => (
  <div className="sc-print-root" aria-hidden="true">
    {Array.from({ length: sheet.rows }).flatMap((_, r) => Array.from({ length: sheet.cols }).map((__, c) => (
      <section key={`${r}-${c}`} className="sc-print-page">
        <svg width={`${A4.w}mm`} height={`${A4.h}mm`} viewBox={`${c * A4.w} ${r * A4.h} ${A4.w} ${A4.h}`} xmlns="http://www.w3.org/2000/svg">
          <SheetArt sheet={sheet} plan={plan} L={L} />
          {/* corner marks and the sheet name, for joining */}
          <g stroke="#000" strokeWidth={0.3} fill="none">
            {[[0, 0], [A4.w, 0], [0, A4.h], [A4.w, A4.h]].map(([dx, dy], i) => <path key={i} d={`M${c * A4.w + dx - (dx ? 6 : -6)},${r * A4.h + dy}H${c * A4.w + dx}V${r * A4.h + dy - (dy ? 6 : -6)}`} />)}
          </g>
          <text x={c * A4.w + A4.w - 4} y={r * A4.h + A4.h - 4} fontSize={6} textAnchor="end" fontWeight={700}>{tileName(c, r)}</text>
          <text x={c * A4.w + 4} y={r * A4.h + A4.h - 4} fontSize={3.4}>{pick(`sheet ${r * sheet.cols + c + 1} of ${sheet.cols * sheet.rows}`, `page ${r * sheet.cols + c + 1} / ${sheet.cols * sheet.rows}`)}</text>
        </svg>
      </section>
    )))}
  </div>
);

// The Print pages tab: the very pages that print (the same art: pieces with their names, cut/stitch lines, fold, grain and
// the 5 cm test square), laid out at real scale across the A4 sheets, with each sheet's number, a legend and Print.
const PrintPreview: React.FC<{ sheet: Sheet; plan: CutPlan; L: 'en' | 'hi'; onPrint: () => void }> = ({ sheet, plan, L, onPrint }) => (
  <div className="sc-fig" data-testid="cut-print-preview">
    <svg viewBox={`-6 -6 ${sheet.cols * A4.w + 12} ${sheet.rows * A4.h + 12}`} className="sc-svg sc-svg-print" role="img" aria-label={pick('A4 pages at real scale', 'A4 pages, asli naap')} style={{ background: '#fff' }}>
      {Array.from({ length: sheet.rows }).flatMap((_, r) => Array.from({ length: sheet.cols }).map((__, c) => (
        <g key={`${r}-${c}`} data-testid="cut-print-page">
          <rect x={c * A4.w} y={r * A4.h} width={A4.w} height={A4.h} fill="#fff" stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 3" />
          <text x={c * A4.w + A4.w - 5} y={r * A4.h + A4.h - 5} textAnchor="end" fontSize={9} fill="#64748b" fontWeight={700}>{tileName(c, r)} · {r * sheet.cols + c + 1}/{sheet.cols * sheet.rows}</text>
        </g>
      )))}
      <SheetArt sheet={sheet} plan={plan} L={L} />
    </svg>
    <ul className="sc-legend" data-testid="cut-print-legend" style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: 12, margin: '8px 0', listStyle: 'none', padding: 0 }}>
      <li><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="currentColor" strokeWidth="2" /></svg> {pick('cut line', 'kaatne ki line')}</li>
      <li><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="currentColor" strokeWidth="1" strokeDasharray="4 3" /></svg> {pick('stitch line', 'silai ki line')}</li>
      <li><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="currentColor" strokeWidth="3" strokeDasharray="8 3" /></svg> {pick('place on fold', 'tah par rakhiye')}</li>
      <li><svg width="28" height="8" aria-hidden="true"><path d="M2,4H26M22,1L26,4L22,7M6,1L2,4L6,7" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg> {pick('grain (along the cloth)', 'kapde ki seedh')}</li>
      <li><svg width="10" height="10" aria-hidden="true"><rect x="1" y="1" width="8" height="8" fill="none" stroke="currentColor" /></svg> {pick('5 cm test square', '5 cm test chaukor')}</li>
    </ul>
    <p className="zb-sub">{pick(`${sheet.cols * sheet.rows} A4 sheets at 100% scale. Measure the 5 cm square on sheet A1 before cutting.`, `${sheet.cols * sheet.rows} A4 page, 100% scale par. Kaatne se pehle A1 par 5 cm chaukor naapiye.`)}</p>
    <button type="button" className="zb-btn zb-btn-primary" data-voice="cut-print-tab" data-testid="cut-print-tab" onClick={onPrint}>{pick('Print these pages', 'Ye page print karo')}</button>
  </div>
);
