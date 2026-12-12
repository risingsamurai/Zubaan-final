// client/ui/VisualCard.tsx — draws show_visual data in the Command Center. The data (names, amounts, dates) comes
// from the server's database query; this file only lays it out. One teal hue for magnitude, text in text colours,
// values labelled directly (no colour-only meaning), a plain list fallback for screen readers.
import React from 'react';
import { Icon } from './Icon.js';

export interface VisualItem { label: string; value?: number; money?: boolean; date?: string | null; sub?: string; tag?: string }
export interface VisualData { kind: 'bar' | 'timeline' | 'list' | 'card' | 'compare'; topic: string; title: { en: string; hi: string }; items: VisualItem[]; source: string }

const LABEL_EN: Record<string, { en: string; hi: string }> = {
  total: { en: 'Total', hi: 'Kul' }, advance: { en: 'Advance', hi: 'Advance' }, balance: { en: 'Balance', hi: 'Baaki' },
  orders: { en: 'Orders', hi: 'Order' }, due: { en: 'Due', hi: 'Tareekh' },
};

const fmtVal = (it: VisualItem) => (it.value == null ? '' : it.money ? `₹${it.value.toLocaleString('en-IN')}` : it.value.toLocaleString('en-IN'));
const fmtDate = (d: string, en: boolean) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString(en ? 'en-IN' : 'hi-IN', { day: 'numeric', month: 'short' }) : d; };

export const VisualCard: React.FC<{ visual: VisualData; language: string; onClose: () => void }> = ({ visual, language, onClose }) => {
  const en = String(language).startsWith('en');
  const title = en ? visual.title.en : visual.title.hi;
  const items = visual.items;
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  return (
    <section className="zc-visual" data-testid="command-visual" data-kind={visual.kind} data-topic={visual.topic} aria-label={title}>
      <header className="zc-brain-head">
        <span className="zc-brain-title"><Icon name="chart" size={14} />{title}</span>
        <span className="zc-vsrc">{en ? 'from your records' : 'aapke record se'}</span>
        <button type="button" className="zc-ghost zc-ghost-sm ml-auto" data-voice="cmd-visual-close" data-testid="command-visual-close" onClick={onClose} aria-label={en ? 'Close' : 'Band karo'}><Icon name="x" size={12} /></button>
      </header>
      {items.length === 0 && <p className="zc-vempty">{en ? 'Nothing to show yet.' : 'Abhi dikhane ko kuch nahi.'}</p>}
      {items.length > 0 && (visual.kind === 'bar' || visual.kind === 'compare') && (
        <ul className="zc-vbars">
          {items.map((it, i) => (
            <li key={i} data-testid="visual-item">
              <span className="zc-vlab" title={it.sub}>{it.label}</span>
              <span className="zc-vtrack"><span className="zc-vbar" style={{ width: `${Math.max(2, ((Number(it.value) || 0) / max) * 100)}%` }} /></span>
              <span className="zc-vval">{fmtVal(it)}</span>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && visual.kind === 'timeline' && (
        <ol className="zc-vtime">
          {items.map((it, i) => (
            <li key={i} data-testid="visual-item"><span className="zc-vdot" /><span className="zc-vdate">{it.date ? fmtDate(it.date, en) : '—'}</span><span className="zc-vlab">{it.label}</span>{it.sub && <span className="zc-vsub">{it.sub}</span>}</li>
          ))}
        </ol>
      )}
      {items.length > 0 && visual.kind === 'list' && (
        <ul className="zc-vlist">
          {items.map((it, i) => (
            <li key={i} data-testid="visual-item"><span className="zc-vlab">{it.label}</span>{it.sub && <span className="zc-vsub">{it.sub}</span>}{it.tag && <span className="zc-vtag" data-testid="visual-tag">{it.tag}</span>}<span className="zc-vval">{it.date ? fmtDate(it.date, en) : fmtVal(it)}</span></li>
          ))}
        </ul>
      )}
      {items.length > 0 && visual.kind === 'card' && (
        <dl className="zc-vcard">
          {items.map((it, i) => (
            <div key={i} data-testid="visual-item"><dt>{(LABEL_EN[it.label] ? (en ? LABEL_EN[it.label].en : LABEL_EN[it.label].hi) : it.label)}</dt><dd>{it.date ? fmtDate(it.date, en) : fmtVal(it)}</dd></div>
          ))}
        </dl>
      )}
    </section>
  );
};
