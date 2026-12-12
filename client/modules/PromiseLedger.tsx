// client/modules/PromiseLedger.tsx — every order with what is still due. Header + metric strip (Total due · Due this
// week · Overdue · Orders), filter chips, one table sorted by due date. A row opens a side sheet; "Open" opens the full
// order. In the narrow panel the table becomes two-line rows. All money and dates are formatted here by code.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { tx } from '@zubaan/shared';
import { PageHead, Metrics, FilterChips, Empty, SideSheet, Facts, Chip, rupees, type Tone } from '../ui/Page';
import { shortDay } from './ChainMind';

interface PromiseLedgerProps {
  onSelectCommitment?: (id: number) => void;
  refreshTrigger?: number;
}

type Row = { id: number; customer_name?: string; item?: string; total_amount?: number; advance_paid?: number; balance?: number; payment_due_date?: string | null; delivery_date?: string | null; status?: string | null; customer_phone?: string | null };
type Filter = 'all' | 'week' | 'overdue' | 'risk';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dueOf = (c: Row) => String(c.delivery_date || c.payment_due_date || '').slice(0, 10) || null;

const STATUS: Record<string, { label: string; tone: Tone }> = {
  acknowledged: { label: 'Dono ne maana', tone: 'ok' },
  shared: { label: 'Bheja gaya, jawab nahi', tone: 'wait' },
  disputed: { label: 'Vivaad: do versions', tone: 'bad' },
  private_note: { label: 'Sirf aapka note', tone: undefined },
};
const statusOf = (s?: string | null) => STATUS[String(s || 'private_note')] || STATUS.private_note;

export const PromiseLedger: React.FC<PromiseLedgerProps> = ({ onSelectCommitment, refreshTrigger }) => {
  const [rows, setRows] = useState<Row[]>([]);
  const [riskIds, setRiskIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [sheetId, setSheetId] = useState<number | null>(null);

  const fetchAll = useCallback(() => {
    fetch('/api/commitments')
      .then((r) => r.json())
      .then((data) => { setRows(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => setLoading(false));
    fetch('/api/chain')
      .then((r) => r.json())
      .then((d) => setRiskIds(new Set((d.risks || []).map((x: { id: number }) => Number(x.id)))))
      .catch(() => { /* no risk column then */ });
  }, []);

  useEffect(() => {
    fetchAll();
    let es: EventSource | null = null;
    try { es = new EventSource('/api/stream'); es.addEventListener('data.changed', () => fetchAll()); } catch { /* polling not needed: local events below */ }
    const onLocal = () => fetchAll();
    window.addEventListener('data.changed', onLocal);
    return () => { es?.close(); window.removeEventListener('data.changed', onLocal); };
  }, [fetchAll]);
  useEffect(() => { if (refreshTrigger) fetchAll(); }, [refreshTrigger, fetchAll]);

  const today = ymd(new Date());
  const weekEnd = ymd(new Date(Date.now() + 6 * 86400000));
  const isOverdue = (c: Row) => { const d = dueOf(c); return !!d && d < today && Number(c.balance) > 0; };
  const isWeek = (c: Row) => { const d = dueOf(c); return !!d && d >= today && d <= weekEnd && Number(c.balance) > 0; };

  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const da = dueOf(a); const db = dueOf(b);
    if (da && db) return da.localeCompare(db) || a.id - b.id;
    return da ? -1 : db ? 1 : a.id - b.id;
  }), [rows]);
  const lists: Record<Filter, Row[]> = {
    all: sorted,
    week: sorted.filter(isWeek),
    overdue: sorted.filter(isOverdue),
    risk: sorted.filter((c) => riskIds.has(c.id)),
  };
  const shown = lists[filter];
  const sum = (xs: Row[]) => xs.reduce((n, c) => n + Math.max(0, Number(c.balance) || 0), 0);
  const sheet = rows.find((c) => c.id === sheetId) || null;

  const dueCell = (c: Row) => {
    const d = dueOf(c);
    return <span className={isOverdue(c) ? 'zb-bad' : ''}>{d ? shortDay(d) : '—'}</span>;
  };

  return (
    <div className="zb-page" data-voice="promise-ledger-screen" data-testid="ledger-page">
      <PageHead title="Promise Ledger" sub={tx('Order, advance, balance aur grahak ki zubaan ka auditable hisaab.')} />

      <Metrics testid="pl-metrics" items={[
        { label: tx('Kul baaki'), value: rupees(sum(rows)), tone: sum(rows) > 0 ? 'wait' : undefined },
        { label: tx('Is hafte'), value: rupees(sum(lists.week)) },
        { label: tx('Der se'), value: rupees(sum(lists.overdue)), tone: lists.overdue.length ? 'bad' : undefined },
        { label: tx('Kul order'), value: rows.length },
      ]} />

      <FilterChips<Filter> testPrefix="pl-filter" value={filter} onChange={setFilter} options={[
        { id: 'all', label: tx('Sab'), count: lists.all.length },
        { id: 'week', label: tx('Is hafte'), count: lists.week.length },
        { id: 'overdue', label: tx('Der se'), count: lists.overdue.length },
        { id: 'risk', label: tx('Risk mein'), count: lists.risk.length },
      ]} />

      {loading ? (
        <Empty>{tx('Records load ho rahe hain...')}</Empty>
      ) : rows.length === 0 ? (
        <Empty testid="pl-empty">{tx('Abhi tak koi order record nahi hai. Boliye: "Naya order banao".')}</Empty>
      ) : shown.length === 0 ? (
        <Empty testid="pl-empty-filter">{tx('Is filter mein koi order nahi.')}</Empty>
      ) : (
        <>
          <div className="zb-table-wrap zb-wide">
            <table className="zb-table" data-testid="pl-table">
              <thead>
                <tr>
                  <th>{tx('Customer')}</th><th>{tx('Item')}</th>
                  <th className="zb-num">{tx('Total')}</th><th className="zb-num">{tx('Advance')}</th><th className="zb-num">{tx('Baaqi')}</th>
                  <th>{tx('Due Date')}</th><th>{tx('Status')}</th><th aria-label="actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => {
                  const st = statusOf(c.status);
                  return (
                    <tr key={c.id} className="zb-click" data-voice="pl-row" data-testid="pl-row" data-id={c.id} onClick={() => setSheetId(c.id)}>
                      <td className="font-medium text-white">{c.customer_name || tx('Grahak')}{riskIds.has(c.id) && <span className="ml-2"><Chip tone="bad">{tx('Risk')}</Chip></span>}</td>
                      <td className="text-gray-400">{c.item || '—'}</td>
                      <td className="zb-num">{rupees(c.total_amount)}</td>
                      <td className="zb-num zb-ok">{rupees(c.advance_paid)}</td>
                      <td className={`zb-num ${Number(c.balance) > 0 ? (isOverdue(c) ? 'zb-bad' : 'zb-wait') : ''}`}>{rupees(c.balance)}</td>
                      <td>{dueCell(c)}</td>
                      <td><Chip tone={st.tone}>{tx(st.label)}</Chip></td>
                      <td className="zb-row-actions">
                        <button type="button" data-voice="pl-open-row" className="zb-link" onClick={(e) => { e.stopPropagation(); onSelectCommitment?.(c.id); }}>{tx('Kholo')}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* narrow panel / phone: name + item, balance; due + status */}
          <div className="zb-compact" data-testid="pl-compact">
            {shown.map((c) => {
              const st = statusOf(c.status);
              return (
                <button key={c.id} type="button" className="zb-crow" data-voice="pl-row" data-id={c.id} onClick={() => setSheetId(c.id)}>
                  <span className="zb-c1"><span className="font-medium">{c.customer_name || tx('Grahak')}</span><span className="text-gray-400"> · {c.item || '—'}</span></span>
                  <span className={`zb-c2 ${Number(c.balance) > 0 ? (isOverdue(c) ? 'zb-bad' : 'zb-wait') : ''}`}>{rupees(c.balance)}</span>
                  <span className="zb-c3">{dueCell(c)}{riskIds.has(c.id) ? <> · <span className="zb-bad">{tx('Risk')}</span></> : null}</span>
                  <span className="zb-c4"><Chip tone={st.tone}>{tx(st.label)}</Chip></span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <SideSheet open={!!sheet} title={sheet ? `${sheet.customer_name || tx('Grahak')} · ${sheet.item || ''}` : ''} onClose={() => setSheetId(null)} testid="pl-sheet">
        {sheet && (
          <>
            <Facts rows={[
              [tx('Total'), rupees(sheet.total_amount)],
              [tx('Advance'), <span className="zb-ok">{rupees(sheet.advance_paid)}</span>],
              [tx('Baaqi'), <span className={Number(sheet.balance) > 0 ? (isOverdue(sheet) ? 'zb-bad' : 'zb-wait') : ''}>{rupees(sheet.balance)}</span>],
              [tx('Due Date'), dueCell(sheet)],
              [tx('Status'), <Chip tone={statusOf(sheet.status).tone}>{tx(statusOf(sheet.status).label)}</Chip>],
              ...(riskIds.has(sheet.id) ? [[tx('Risk'), <span className="zb-bad">{tx('Risk mein')}</span>] as [React.ReactNode, React.ReactNode]] : []),
            ]} />
            <div className="zb-actions">
              <button type="button" data-voice="pl-open-row" data-testid="pl-sheet-open" className="zb-btn" onClick={() => { const id = sheet.id; setSheetId(null); onSelectCommitment?.(id); }}>{tx('Poora order kholo')} →</button>
            </div>
          </>
        )}
      </SideSheet>
    </div>
  );
};
