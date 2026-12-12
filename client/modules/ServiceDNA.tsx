// client/modules/ServiceDNA.tsx — past repairs per vehicle or item. Vehicles/items on the left (customer · item, visits,
// last visit), the chosen one's repair history on the right as a compact timeline. Stacks in the narrow panel.
import React, { useEffect, useMemo, useState } from 'react';
import { linkUi, tx } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip, rupees } from '../ui/Page';
import { shortDay } from './ChainMind';

type Entry = { id: number; customer_name?: string; label?: string; work_done?: string; parts?: string; notes?: string; cost?: number | null; date?: string; commitment_id?: number | null; next_service_due?: string | null };
type Asset = { key: string; customer: string; label: string; visits: Entry[]; last: string; due: string | null; spent: number };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const ServiceDNA: React.FC<{ language?: string; onOpenOrder?: (id: number) => void }> = ({ language, onOpenOrder }) => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [pick, setPick] = useState<string | null>(null);

  const fetchEntries = () => {
    fetch('/api/service-entries').then((r) => r.json()).then((d) => { setEntries(Array.isArray(d) ? d : []); setLoaded(true); }).catch(() => setLoaded(true));
  };
  useEffect(() => { fetchEntries(); }, []);
  useDataChanged(fetchEntries);

  const q = customerQuery.trim().toLowerCase();
  const filtered = q ? entries.filter((e) => e.customer_name?.toLowerCase().includes(q) || e.label?.toLowerCase().includes(q)) : entries;
  const assets: Asset[] = useMemo(() => {
    const m = new Map<string, Asset>();
    for (const e of filtered) {
      const key = `${e.customer_name || ''}|${e.label || ''}`;
      const a = m.get(key) || { key, customer: e.customer_name || tx('Grahak'), label: e.label || '', visits: [], last: '', due: null, spent: 0 };
      a.visits.push(e);
      if (String(e.date || '') > a.last) a.last = String(e.date || '');
      if (e.next_service_due && (!a.due || e.next_service_due > a.due)) a.due = e.next_service_due;
      a.spent += Number(e.cost) || 0;
      m.set(key, a);
    }
    for (const a of m.values()) a.visits.sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
    return [...m.values()].sort((x, y) => y.last.localeCompare(x.last));
  }, [filtered]);

  const soon = ymd(new Date(Date.now() + 7 * 86400000));
  const dueSoon = assets.filter((a) => a.due && a.due <= soon).length;
  const chosen = assets.find((a) => a.key === pick) || assets[0] || null;

  return (
    <div className="zb-page" data-testid="service-dna-page">
      <PageHead title="Service DNA" sub={tx('Grahak ya gaadi ke aadhar par pichhla kaam aur part badalne ka timestamped record.')} />
      <Metrics testid="sd-metrics" items={[
        { label: tx('Gaadi / saamaan'), value: assets.length },
        { label: tx('Kaam ke record'), value: filtered.length },
        { label: tx('Service jaldi'), value: dueSoon, tone: dueSoon ? 'wait' : undefined },
        { label: tx('Kul bill'), value: rupees(entries.reduce((n, e) => n + (Number(e.cost) || 0), 0)) },
      ]} />

      <div className="zb-form">
        <input type="text" value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} data-voice="sd-search"
          placeholder={tx('Filter by customer name or vehicle (e.g., Rahul, Splendor)...')} />
        {customerQuery && <button onClick={() => setCustomerQuery('')} data-voice="sd-clear" className="zb-btn">{tx('Clear')}</button>}
      </div>

      {loaded && assets.length === 0 ? (
        <Empty testid="sd-empty">{tx('Abhi koi service record nahi. Boliye: "service record jodo: chain badli, 1800"')}</Empty>
      ) : (
        <div className="zb-split">
          <div className="zb-compact" style={{ display: 'flex' }} data-testid="sd-assets">
            {assets.map((a) => (
              <button key={a.key} type="button" className={`zb-crow ${chosen?.key === a.key ? 'zb-crow-on' : ''}`} data-voice="sd-pick" aria-pressed={chosen?.key === a.key} onClick={() => setPick(a.key)}>
                <span className="zb-c1"><span className="font-medium">{a.customer}</span>{a.label ? <span className="text-gray-400"> · {a.label}</span> : null}</span>
                <span className="zb-c2 text-gray-400 text-xs">{a.visits.length} {tx('baar')}</span>
                <span className="zb-c3">{tx('Pichhli baar')} {shortDay(a.last)}</span>
                <span className="zb-c4">{a.due ? <Chip tone={a.due <= soon ? 'wait' : undefined}>{tx('Agli service')} {shortDay(a.due)}</Chip> : null}</span>
              </button>
            ))}
          </div>
          {chosen && (
            <section className="zb-card" data-testid="sd-history">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-white">{chosen.customer}{chosen.label ? ` · ${chosen.label}` : ''}</h3>
                <span className="text-[13px] text-gray-400 tabular-nums">{rupees(chosen.spent)}</span>
              </div>
              <ol className="zb-tl">
                {chosen.visits.map((e) => (
                  <li key={e.id} className="zb-tl-row" data-testid="sd-visit">
                    <span className="zb-tl-dot zb-tl-ok" aria-hidden="true" />
                    <span className="zb-tl-text"><span className="text-white">{e.work_done || '—'}</span>{e.parts ? <span className="text-gray-400"> · {e.parts}</span> : null}{e.notes ? <span className="text-gray-500"> · {e.notes}</span> : null}</span>
                    <span className="zb-tl-time">{shortDay(e.date)}{e.cost != null ? ` · ${rupees(e.cost)}` : ''}</span>
                    <span className="zb-tl-play">{e.commitment_id ? <button type="button" onClick={() => onOpenOrder?.(Number(e.commitment_id))} data-voice="sd-open-order" className="zb-link text-[13px]">{linkUi(language, 'openOrder')}</button> : null}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
