// client/modules/ChainMind.tsx — which part holds up which order. One compact list grouped by part (supplier, expected
// date, late or waiting) with the orders that need it, each with its due date and the likely date computed by the
// server (code, "anumaan"). A small diagram only on request. Links to FutureSight. Voice hints live in the "?" card.
import React, { useCallback, useEffect, useState } from 'react';
import { useDataChanged } from '../voice/dataChanged.js';
import { linkUi, tx } from '@zubaan/shared';

interface ChainOrder { id: number; name: string; item: string; due: string | null; likely: string | null; days_late: number; at_risk: boolean }
interface ChainPart { id: number; name: string; supplier: string | null; status: string; expected: string | null; late: boolean; orders: ChainOrder[] }
interface ChainData { parts: ChainPart[]; risks: Array<{ id: number }>; unlinked_late: string[] }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDay = (ymd: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : '—'; };

export const ChainMind: React.FC<{ language?: string; onOpenOrder?: (id: number) => void; onOpenFutureSight?: () => void }> = ({ language, onOpenOrder, onOpenFutureSight }) => {
  const [data, setData] = useState<ChainData>({ parts: [], risks: [], unlinked_late: [] });
  const [loaded, setLoaded] = useState(false);
  const [newDepName, setNewDepName] = useState('');
  const [newDepDate, setNewDepDate] = useState('');
  const [diagram, setDiagram] = useState(false);

  const refresh = useCallback(() => {
    fetch('/api/chain').then((r) => r.json()).then((d) => { setData({ parts: d.parts || [], risks: d.risks || [], unlinked_late: d.unlinked_late || [] }); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  const setStatus = (id: number, status: 'delayed' | 'arrived') =>
    fetch(`/api/dependencies/${id}/update`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }).then(refresh);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDepName.trim()) return;
    fetch('/api/dependencies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newDepName, expected_date: newDepDate || null }) })
      .then(() => { setNewDepName(''); setNewDepDate(''); refresh(); });
  };

  // a one-tap WhatsApp for an order whose date may move: the server makes the message (code), the owner sends it
  const openWhatsApp = async (orderId: number) => {
    const w = window.open('', '_blank');
    try {
      const d = await (await fetch(`/api/whatsapp/${orderId}`)).json();
      if (w && d.wa_url) w.location.href = d.wa_url; else w?.close();
    } catch { w?.close(); }
  };

  const late = data.parts.filter((p) => p.late);
  const linked = data.parts.reduce((n, p) => n + p.orders.length, 0);

  return (
    <div className="zb-page" data-testid="chainmind-page">
      <header className="zb-head">
        <div>
          <h2 className="zb-title">ChainMind</h2>
          <p className="zb-sub">{tx('Kaunsa part kis order ko rok raha hai')}</p>
        </div>
        <div className="zb-actions">
          <button type="button" data-voice="cm-diagram" className="zb-btn" onClick={() => setDiagram((v) => !v)} aria-pressed={diagram}>{diagram ? tx('Diagram chhupao') : tx('Diagram dikhao')}</button>
          <button type="button" data-voice="cm-open-futuresight" className="zb-btn" onClick={() => onOpenFutureSight?.()}>{tx('FutureSight dekho')} →</button>
        </div>
      </header>

      <dl className="zb-metrics" data-testid="cm-metrics">
        <div><dt>{tx('Khule parts')}</dt><dd>{data.parts.length}</dd></div>
        <div><dt>{tx('Late parts')}</dt><dd className={late.length ? 'zb-bad' : ''}>{late.length}</dd></div>
        <div><dt>{tx('Jude orders')}</dt><dd>{linked}</dd></div>
        <div><dt>{tx('Risk mein orders')}</dt><dd className={data.risks.length ? 'zb-bad' : ''}>{data.risks.length}</dd></div>
      </dl>

      {diagram && data.parts.length > 0 && <ChainDiagram parts={data.parts} />}

      {loaded && data.parts.length === 0 ? (
        <p className="zb-empty" data-testid="cm-empty">{tx('Abhi koi part khula nahi. Boliye: "Ravi ke order ko zari chahiye, Surat Textiles se"')}</p>
      ) : (
        <div className="zb-table-wrap">
          <table className="zb-table" data-testid="cm-table">
            <thead>
              <tr><th>{tx('Part / grahak')}</th><th>{tx('Supplier')}</th><th>{tx('Tareekh')}</th><th>{tx('Anumaan tareekh')}</th><th>{tx('Haal')}</th><th aria-label="actions" /></tr>
            </thead>
            {data.parts.map((p) => (
              <tbody key={p.id} data-testid="cm-part" data-late={p.late ? '1' : '0'}>
                <tr className="zb-group">
                  <td className="font-medium text-white">{p.name}</td>
                  <td>{p.supplier || '—'}</td>
                  <td>{shortDay(p.expected)}</td>
                  <td />
                  <td><span className={`zb-chip ${p.late ? 'zb-chip-bad' : 'zb-chip-wait'}`}>{p.late ? tx('Late') : tx('Aana baaki')}</span></td>
                  <td className="zb-row-actions">
                    {p.status !== 'delayed' && <button type="button" data-voice="cm-delay" className="zb-link" onClick={() => setStatus(p.id, 'delayed')}>{tx('Mark Delayed')}</button>}
                    <button type="button" data-voice="cm-update" className="zb-link" onClick={() => setStatus(p.id, 'arrived')}>{tx('Mark Arrived')}</button>
                  </td>
                </tr>
                {p.orders.length === 0 && (
                  <tr data-testid="cm-affected-orders"><td className="zb-indent text-gray-500" colSpan={6}>{linkUi(language, 'notLinked')}</td></tr>
                )}
                {p.orders.map((o) => (
                  <tr key={o.id} data-testid="cm-affected-orders" data-risk={o.at_risk ? '1' : '0'}>
                    <td className="zb-indent">
                      <button type="button" data-voice="cm-open-row" className="zb-link" onClick={() => onOpenOrder?.(o.id)}>{o.name}</button>
                      {o.item && <span className="text-gray-500"> · {o.item}</span>}
                    </td>
                    <td />
                    <td>{shortDay(o.due)}</td>
                    <td className={o.days_late > 0 ? 'zb-bad' : ''}>{o.at_risk ? (o.likely ? `${shortDay(o.likely)}${o.days_late > 0 ? ` (+${o.days_late})` : ''}` : tx('Pata nahi')) : shortDay(o.likely)}</td>
                    <td>{o.at_risk ? <span className="zb-chip zb-chip-bad">{tx('Risk')}</span> : <span className="zb-chip zb-chip-ok">{tx('Theek')}</span>}</td>
                    <td className="zb-row-actions">{o.at_risk && <button type="button" data-voice="cm-send-whatsapp" className="zb-link" onClick={() => void openWhatsApp(o.id)}>WhatsApp</button>}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}

      <form onSubmit={handleCreate} className="zb-form" aria-label={tx('Naya part')}>
        <input type="text" value={newDepName} onChange={(e) => setNewDepName(e.target.value)} data-voice="cm-input-name" placeholder={tx('Part / Material Name (e.g., Brake pad)')} />
        <input type="text" value={newDepDate} onChange={(e) => setNewDepDate(e.target.value)} data-voice="cm-input-date" placeholder={tx('Expected Date (YYYY-MM-DD)')} className="w-44" />
        <button type="submit" data-voice="cm-link" className="zb-btn">{tx('Add')}</button>
      </form>
    </div>
  );
};

/** A small part → order diagram (only when asked). Late parts and at-risk orders in red. */
const ChainDiagram: React.FC<{ parts: ChainPart[] }> = ({ parts }) => {
  const rows = parts.slice(0, 6);
  const orders = [...new Map(rows.flatMap((p) => p.orders).map((o) => [o.id, o])).values()].slice(0, 10);
  const h = Math.max(rows.length, orders.length) * 34 + 16;
  const py = (i: number) => 20 + i * 34; const oy = (i: number) => 20 + i * 34;
  return (
    <svg className="zb-diagram" viewBox={`0 0 520 ${h}`} role="img" aria-label="ChainMind diagram" data-testid="cm-diagram">
      {rows.map((p, i) => p.orders.map((o) => { const j = orders.findIndex((x) => x.id === o.id); return j < 0 ? null : <path key={`${p.id}-${o.id}`} d={`M170 ${py(i)} C 260 ${py(i)}, 260 ${oy(j)}, 350 ${oy(j)}`} fill="none" stroke={o.at_risk ? '#f87171' : '#3f5a7a'} strokeWidth={1.5} />; }))}
      {rows.map((p, i) => <g key={p.id}><rect x={8} y={py(i) - 12} width={162} height={24} rx={6} fill={p.late ? '#3b1219' : '#13233b'} stroke={p.late ? '#f87171' : '#2b4a70'} /><text x={18} y={py(i) + 4} fontSize={12} fill="#e5e7eb">{p.name.slice(0, 20)}</text></g>)}
      {orders.map((o, j) => <g key={o.id}><rect x={350} y={oy(j) - 12} width={162} height={24} rx={6} fill={o.at_risk ? '#3b1219' : '#132b22'} stroke={o.at_risk ? '#f87171' : '#2f6b52'} /><text x={360} y={oy(j) + 4} fontSize={12} fill="#e5e7eb">{o.name.slice(0, 20)}</text></g>)}
    </svg>
  );
};
