// client/ui/Page.tsx — the compact feature-page pattern (Part 9): one-line header, a metric strip, then the content.
// Tables come with a compact two-line list for the narrow right panel (CSS container query on .zb-page), a row opens
// a side sheet (never a new page), and an empty state says what to say. Money is formatted here, by code.
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { tx } from '@zubaan/shared';

export const rupees = (n: number | null | undefined) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export const PageHead: React.FC<{ title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode }> = ({ title, sub, actions }) => (
  <header className="zb-head">
    <div className="min-w-0">
      <h2 className="zb-title">{title}</h2>
      {sub && <p className="zb-sub">{sub}</p>}
    </div>
    {actions && <div className="zb-actions">{actions}</div>}
  </header>
);

export type Tone = 'ok' | 'wait' | 'bad' | undefined;
export const Metrics: React.FC<{ items: Array<{ label: React.ReactNode; value: React.ReactNode; tone?: Tone; testid?: string }>; testid?: string }> = ({ items, testid }) => (
  <dl className="zb-metrics" data-testid={testid}>
    {items.map((m, i) => (
      <div key={i} data-testid={m.testid}><dt>{m.label}</dt><dd className={m.tone ? `zb-${m.tone}` : ''}>{m.value}</dd></div>
    ))}
  </dl>
);

export const Chip: React.FC<{ tone?: Tone; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`zb-chip ${tone ? `zb-chip-${tone}` : 'zb-chip-plain'}`}>{children}</span>
);

/** Filter chips in one row (All / Due this week / ...). Voice ids zb-filter-<id> (all, week, overdue, risk). */
export function FilterChips<T extends string>({ value, options, onChange, testPrefix }: { value: T; options: Array<{ id: T; label: React.ReactNode; count?: number }>; onChange: (v: T) => void; testPrefix: string }) {
  return (
    <div className="zb-filters" role="tablist">
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} data-voice={`zb-filter-${o.id}`} data-testid={`${testPrefix}-${o.id}`}
          className="zb-filter" onClick={() => onChange(o.id)}>
          {o.label}{typeof o.count === 'number' && <span className="zb-filter-n">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const Empty: React.FC<{ children: React.ReactNode; testid?: string }> = ({ children, testid }) => (
  <p className="zb-empty" data-testid={testid}>{children}</p>
);

/** A detail side sheet over the right edge. Escape or the × closes it. */
export const SideSheet: React.FC<{ open: boolean; title: React.ReactNode; onClose: () => void; children: React.ReactNode; testid?: string }> = ({ open, title, onClose, children, testid }) => {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  // a portal: the page is a CSS container (layout containment), which would hold a fixed sheet inside it
  return createPortal(
    <div className="zb-sheet-scrim" onClick={onClose} data-testid={testid ? `${testid}-scrim` : undefined}>
      <aside className="zb-sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid={testid}>
        <div className="zb-sheet-head">
          <h3 className="zb-sheet-title">{title}</h3>
          <button type="button" data-voice="sheet-close" data-testid="sheet-close" aria-label={tx('Band karo')} className="zb-sheet-x" onClick={onClose}>×</button>
        </div>
        <div className="zb-sheet-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
};

/** Label/value pairs inside a side sheet. */
export const Facts: React.FC<{ rows: Array<[React.ReactNode, React.ReactNode]> }> = ({ rows }) => (
  <dl className="zb-facts">
    {rows.map(([k, v], i) => <React.Fragment key={i}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
  </dl>
);
