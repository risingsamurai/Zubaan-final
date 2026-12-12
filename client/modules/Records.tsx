// client/modules/Records.tsx — Records: the shop A to Z in one read-only place. Every number comes from the
// server's code over the stored rows (/api/records/*). This page never writes: actions open the existing module.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { tx, getUiLang, recMoney, RECORDS_TABS, type RecordsTab } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Chip, SideSheet, Facts, Empty } from '../ui/Page';
import { CommitmentDetail } from './CommitmentDetail.js';

type Period = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';
type Row = Record<string, string | number | null>;
interface Summary {
  range: { from: string; to: string; period: string }; earned: number; to_collect: number; to_collect_count: number; overdue: number; overdue_count: number;
  spent: { bills: number | null; workers: number | null; expenses: number | null; supplier_payments: number | null; total: number }; net: number;
  orders: { total: number; by_state: Record<string, number> }; top_debtor: { name: string; balance: number } | null;
  monthly: Array<{ month: string; earned: number; spent: number }>; tabs: { suppliers: boolean; workers: boolean };
  chain: { ok: boolean; entries: number; orders: number; breaks: Array<{ commitment_id: number; version: number | null }>; checked_at: string };
}
export interface RecordsFilters { tab?: RecordsTab | null; status?: string | null; period?: Period | null; q?: string | null; sort?: string | null; highlight?: string | null }

const PERIODS: Array<[Period, string, string]> = [['today', 'Aaj', 'rc-period-today'], ['week', 'Is hafte', 'rc-period-week'], ['month', 'Is mahine', 'rc-period-month'], ['year', 'Is saal', 'rc-period-year'], ['all', 'Sab', 'rc-period-all'], ['custom', 'Apni tareekh', 'rc-period-custom']];
const TAB_LABEL: Record<RecordsTab, string> = { orders: 'Orders', payments: 'Payment', customers: 'Grahak', suppliers: 'Supplier aur bill', workers: 'Karigar aur mazdoori', activity: 'Gatividhi' };
const STATE_TONE: Record<string, 'ok' | 'wait' | 'bad' | undefined> = { completed: 'ok', due_soon: 'wait', pending: undefined, overdue: 'bad', cancelled: undefined, disputed: 'bad', confirmed: 'ok', not_sent: undefined, clear: 'ok', chain: undefined, record: undefined, payment: 'ok', advance: 'ok' };
const STATE_TEXT: Record<string, string> = { pending: 'Baaki', due_soon: 'Jaldi dena', overdue: 'Der ho gayi', completed: 'Poora hua', cancelled: 'Radd', disputed: 'Vivaad', confirmed: 'Karigar ne sahi kaha', not_sent: 'Nahi bheja', clear: 'Saaf', payment: 'Payment', advance: 'Advance', chain: 'Record', record: 'Record' };
const COLS: Record<RecordsTab, Array<[string, string, 'money' | 'num' | 'text' | 'status' | 'date']>> = {
  orders: [['id', '#', 'num'], ['customer', 'Grahak', 'text'], ['item', 'Cheez', 'text'], ['total', 'Kul', 'money'], ['paid', 'Mila', 'money'], ['balance', 'Baaki rakam', 'money'], ['due', 'Tareekh', 'date'], ['status', 'Sthiti', 'status']],
  payments: [['date', 'Tareekh', 'date'], ['customer', 'Grahak', 'text'], ['item', 'Cheez', 'text'], ['kind', 'Kis tarah', 'status'], ['amount', 'Rakam', 'money']],
  customers: [['customer', 'Grahak', 'text'], ['phone', 'Phone', 'text'], ['orders', 'Orders', 'num'], ['billed', 'Kul bill', 'money'], ['paid', 'Mila', 'money'], ['balance', 'Baaki rakam', 'money'], ['last_order', 'Aakhri order', 'date']],
  suppliers: [['supplier', 'Supplier', 'text'], ['bills', 'Bill', 'num'], ['total', 'Kul', 'money'], ['last_bill', 'Aakhri bill', 'date'], ['rate_changes', 'Rate badle', 'text'], ['status', 'Sthiti', 'status']],
  workers: [['worker', 'Karigar', 'text'], ['pieces', 'Piece', 'num'], ['earned', 'Kamaya', 'money'], ['advances', 'Advance', 'money'], ['paid', 'Diya', 'money'], ['owed', 'Dena hai', 'money'], ['status', 'Pakka', 'status']],
  activity: [['time', 'Samay', 'date'], ['what', 'Kya hua', 'text'], ['who', 'Kiska', 'text'], ['amount', 'Rakam', 'money'], ['status', 'Kahan', 'status']],
};
/** fetch the export and save it from a blob (a plain link download is cancelled by some browsers) */
async function download(url: string) {
  const r = await fetch(url);
  if (!r.ok) return;
  const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || 'zubaan-export';
  const href = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 30000);
}
const appLang = () => (getUiLang() === 'en' ? 'en' : 'hi');
const fmtDate = (v: unknown) => { const s = String(v ?? ''); if (!s) return '—'; const d = s.length > 10 ? new Date(s) : new Date(`${s}T00:00:00Z`); return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat(appLang() === 'en' ? 'en-IN' : 'hi-IN', { day: 'numeric', month: 'short', year: '2-digit', ...(s.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: s.length > 10 ? 'Asia/Kolkata' : 'UTC' }).format(d) : s; };

export const Records: React.FC<{ openOrder: (id: number) => void; navigate: (screen: string) => void; speak: (line: string) => Promise<void> }> = ({ openOrder, navigate }) => {
  const [period, setPeriod] = useState<Period>('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [tab, setTab] = useState<RecordsTab>('orders');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: '', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [sum, setSum] = useState<Summary | null>(null);
  const [list, setList] = useState<{ rows: Row[]; total: number; page: number; pages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Row | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);

  const params = useMemo(() => {
    const p = new URLSearchParams({ period, lang: appLang() });
    if (period === 'custom') { if (custom.from) p.set('from', custom.from); if (custom.to) p.set('to', custom.to); }
    return p;
  }, [period, custom]);
  const listParams = useMemo(() => {
    const p = new URLSearchParams(params);
    p.set('type', tab); p.set('page', String(page));
    if (status) p.set('status', status);
    if (q.trim()) p.set('q', q.trim());
    if (sort.key) { p.set('sort', sort.key); p.set('dir', sort.dir); }
    return p;
  }, [params, tab, page, status, q, sort]);

  const loadSummary = useCallback(async () => { try { setSum(await (await fetch(`/api/records/summary?${params}`)).json()); } catch { /* keep last */ } }, [params]);
  const loadList = useCallback(async () => {
    setLoading(true);
    try { setList(await (await fetch(`/api/records/list?${listParams}`)).json()); } catch { /* keep last */ } finally { setLoading(false); }
  }, [listParams]);
  useEffect(() => { void loadSummary(); }, [loadSummary]);
  useEffect(() => { const t = window.setTimeout(() => void loadList(), q ? 250 : 0); return () => window.clearTimeout(t); }, [loadList, q]);
  useDataChanged(() => { void loadSummary(); void loadList(); });

  const exportCsv = useCallback(() => {
    const p = new URLSearchParams(listParams); p.delete('page');
    void download(`/api/records/export.csv?${p}`);
  }, [listParams]);
  const exportWord = useCallback(() => {
    const p = new URLSearchParams(params);
    void download(`/api/records/export.docx?${p}`);
  }, [params]);

  // voice: filters, questions (highlight) and export arrive as window events from App
  useEffect(() => {
    const onFilter = (e: Event) => {
      const f = (e as CustomEvent<RecordsFilters>).detail || {};
      if (f.period) setPeriod(f.period);
      if (f.tab && RECORDS_TABS.includes(f.tab)) setTab(f.tab);
      setStatus(f.status || ''); setQ(f.q || ''); setPage(1);
      setSort(f.sort ? { key: f.sort, dir: 'desc' } : { key: '', dir: 'desc' });
      setHighlight(f.highlight || null);
      if (f.highlight) window.setTimeout(() => setHighlight(null), 6000);
    };
    const onExport = (e: Event) => { if ((e as CustomEvent).detail?.format === 'word') exportWord(); else exportCsv(); };
    window.addEventListener('zubaan:records-filter', onFilter);
    window.addEventListener('zubaan:records-export', onExport);
    return () => { window.removeEventListener('zubaan:records-filter', onFilter); window.removeEventListener('zubaan:records-export', onExport); };
  }, [exportCsv, exportWord]);

  const pick = (t: RecordsTab, st = '') => { setTab(t); setStatus(st); setPage(1); setSort({ key: '', dir: 'desc' }); };
  const sortBy = (key: string) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }));
  const tabs = RECORDS_TABS.filter((t) => (t === 'suppliers' ? sum?.tabs.suppliers !== false : t === 'workers' ? sum?.tabs.workers !== false : true));
  const cell = (r: Row, key: string, kind: string) => {
    const v = r[key];
    if (kind === 'money') return v == null ? '—' : recMoney(Number(v));
    if (kind === 'date') return fmtDate(v);
    if (kind === 'status') return <Chip tone={STATE_TONE[String(v)]}>{tx(STATE_TEXT[String(v)] || String(v))}</Chip>;
    return v == null || v === '' ? '—' : String(v);
  };
  const s = sum;
  const pend = s ? (s.orders.by_state.pending || 0) + (s.orders.by_state.due_soon || 0) + (s.orders.by_state.overdue || 0) : 0;
  const cards: Array<{ id: string; label: string; value: string; sub: string; voice: string; act: () => void; tone?: string }> = s ? [
    { id: 'earned', label: 'Kul kamaai', value: recMoney(s.earned), sub: tx('mile hue payment'), voice: 'rc-card-earned', act: () => pick('payments') },
    { id: 'to_collect', label: 'Lena baaki', value: recMoney(s.to_collect), sub: `${s.to_collect_count} ${tx('order')}`, voice: 'rc-card-collect', act: () => pick('orders', 'open') },
    { id: 'overdue', label: 'Der wala baaki', value: recMoney(s.overdue), sub: `${s.overdue_count} ${tx('order')}`, voice: 'rc-card-overdue', act: () => pick('orders', 'overdue'), tone: s.overdue ? 'bad' : undefined },
    { id: 'spent', label: 'Kharch', value: recMoney(s.spent.total), sub: tx('bill, mazdoori, kharch'), voice: 'rc-card-spent', act: () => pick('activity', 'record') },
    { id: 'net', label: 'Bachat', value: recMoney(s.net), sub: tx('kamaai minus kharch'), voice: 'rc-card-net', act: () => pick('payments'), tone: s.net < 0 ? 'bad' : 'ok' },
    { id: 'orders', label: 'Orders', value: String(s.orders.total), sub: `${pend} ${tx('baaki')} · ${s.orders.by_state.completed || 0} ${tx('poore')}`, voice: 'rc-card-orders', act: () => pick('orders') },
  ] : [];
  const maxBar = Math.max(1, ...(s?.monthly || []).flatMap((m) => [m.earned, m.spent]));
  const stateOrder = ['completed', 'pending', 'due_soon', 'overdue', 'disputed', 'cancelled'];
  const stateColor: Record<string, string> = { completed: '#34d399', pending: '#a1a1aa', due_soon: '#fbbf24', overdue: '#f87171', disputed: '#fb7185', cancelled: '#52525b' };
  const ordersTotal = Math.max(1, s?.orders.total || 0);

  return (
    <div className="zb-page zb-records" data-testid="rc-page">
      <PageHead
        title={tx('Records')}
        sub={tx('Dukaan ka poora hisaab ek jagah: sirf dekhne ke liye; har number code ne gina.')}
        actions={<>
          <label className="sr-only" htmlFor="rc-search">{tx('Dhoondho')}</label>
          <input id="rc-search" data-voice="rc-search" type="search" className="zb-btn w-56 max-w-full" placeholder={tx('Grahak, order #, cheez, phone')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <button type="button" data-voice="rc-export" className="zb-btn" onClick={exportCsv}>{tx('CSV export')}</button>
          <button type="button" data-voice="rc-export-word" className="zb-btn" onClick={exportWord}>{tx('Word export')}</button>
        </>}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label={tx('Samay')}>
        {PERIODS.map(([id, label, voice]) => (
          <button key={id} type="button" data-voice={`rc-period-${id}`} data-testid={voice} aria-pressed={period === id} className={`zb-chip ${period === id ? 'zb-chip-ok' : 'zb-chip-plain'} cursor-pointer`} onClick={() => { setPeriod(id); setPage(1); }}>{tx(label)}</button>
        ))}
        {period === 'custom' && (<>
          <label className="sr-only" htmlFor="rc-from">{tx('Se')}</label>
          <input id="rc-from" data-voice="rc-from" type="date" className="zb-btn" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
          <label className="sr-only" htmlFor="rc-to">{tx('Tak')}</label>
          <input id="rc-to" data-voice="rc-to" type="date" className="zb-btn" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
        </>)}
        {s && (
          <span className={`ml-auto text-xs ${s.chain.ok ? 'text-emerald-300' : 'text-red-300'}`} data-testid="rc-chain" role="status">
            {s.chain.ok
              ? `${tx('Record chain check hua')} · ${tx('sahi')} · ${s.chain.entries} ${tx('entry')} · ${fmtDate(s.chain.checked_at)}`
              : `${tx('Record chain mein gadbad')}: ${s.chain.breaks.map((b) => `#${b.commitment_id}`).join(', ')}`}
          </span>
        )}
      </div>

      <div className="rc-cards mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" data-testid="rc-cards">
        {!s ? Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-zinc-900" />) : cards.map((c) => (
          <button key={c.id} type="button" data-voice={`rc-card-${c.id}`} data-testid={`rc-card-${c.id}`} onClick={c.act}
            className={`min-w-0 rounded-lg border p-3 text-left transition hover:border-zinc-500 ${highlight === c.id ? 'border-sky-400 ring-2 ring-sky-400/60' : 'border-zinc-800'} bg-zinc-950`}>
            <div className="truncate text-xs text-zinc-400">{tx(c.label)}</div>
            <div className={`mt-1 truncate font-mono text-xl ${c.tone === 'bad' ? 'text-red-300' : c.tone === 'ok' ? 'text-emerald-300' : 'text-zinc-100'}`}>{c.value}</div>
            <div className="truncate text-xs text-zinc-500">{c.sub}</div>
          </button>
        ))}
      </div>
      {s && (
        <div className="mt-1 text-xs text-zinc-500" data-testid="rc-spent-parts">
          {tx('Kharch')}: {tx('Bill')} {s.spent.bills == null ? tx('abhi track nahi') : recMoney(s.spent.bills)} · {tx('Mazdoori')} {s.spent.workers == null ? tx('abhi track nahi') : recMoney(s.spent.workers)} · {tx('Galla kharch')} {s.spent.expenses == null ? tx('abhi track nahi') : recMoney(s.spent.expenses)} · {tx('Supplier ko payment')} <span data-testid="rc-not-tracked">{tx('abhi track nahi')}</span>
        </div>
      )}

      {s && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <figure className="rounded-lg border border-zinc-800 p-3" data-testid="rc-chart-month">
            <figcaption className="mb-2 flex items-center gap-3 text-xs text-zinc-400">{tx('Mahine ke hisaab se kamaai aur kharch')}
              <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-emerald-400" />{tx('Kamaai')}</span>
              <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-rose-400" />{tx('Kharch')}</span>
            </figcaption>
            {s.monthly.length === 0 ? <div className="text-xs text-zinc-500">{tx('Is samay mein kuch nahi.')}</div> : (
              <svg viewBox={`0 0 ${Math.max(1, s.monthly.length) * 48} 100`} className="h-28 w-full" role="img" aria-label={s.monthly.map((m) => `${m.month}: ${tx('Kamaai')} ${recMoney(m.earned)}, ${tx('Kharch')} ${recMoney(m.spent)}`).join('; ')}>
                {s.monthly.map((m, i) => {
                  const he = (m.earned / maxBar) * 80; const hs = (m.spent / maxBar) * 80;
                  return (
                    <g key={m.month}>
                      <rect x={i * 48 + 8} y={86 - he} width={14} height={he} fill="#34d399"><title>{`${m.month} ${tx('Kamaai')} ${recMoney(m.earned)}`}</title></rect>
                      <rect x={i * 48 + 24} y={86 - hs} width={14} height={hs} fill="#fb7185"><title>{`${m.month} ${tx('Kharch')} ${recMoney(m.spent)}`}</title></rect>
                      <text x={i * 48 + 23} y={98} textAnchor="middle" fontSize="9" fill="#a1a1aa">{m.month.slice(5)}/{m.month.slice(2, 4)}</text>
                    </g>
                  );
                })}
              </svg>
            )}
          </figure>
          <figure className="rounded-lg border border-zinc-800 p-3" data-testid="rc-chart-status">
            <figcaption className="mb-2 text-xs text-zinc-400">{tx('Orders sthiti ke hisaab se')} · {s.orders.total}</figcaption>
            <div className="flex h-6 w-full overflow-hidden rounded" role="img" aria-label={stateOrder.filter((k) => s.orders.by_state[k]).map((k) => `${tx(STATE_TEXT[k])} ${s.orders.by_state[k]}`).join(', ') || tx('Koi order nahi')}>
              {stateOrder.filter((k) => s.orders.by_state[k]).map((k) => (
                <div key={k} style={{ width: `${(s.orders.by_state[k] / ordersTotal) * 100}%`, background: stateColor[k] }} title={`${tx(STATE_TEXT[k])} ${s.orders.by_state[k]}`} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
              {stateOrder.filter((k) => s.orders.by_state[k]).map((k) => <span key={k} className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: stateColor[k] }} />{tx(STATE_TEXT[k])} {s.orders.by_state[k]}</span>)}
            </div>
          </figure>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1 border-b border-zinc-800" role="tablist">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} data-voice={`rc-tab-${t}`} data-testid={`rc-tab-${t}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t ? 'border-sky-400 text-zinc-100' : 'border-transparent text-zinc-400 hover:text-zinc-200'}`} onClick={() => pick(t)}>{tx(TAB_LABEL[t])}</button>
        ))}
        {tab === 'orders' && (
          <>
            <label className="sr-only" htmlFor="rc-status">{tx('Sthiti')}</label>
            <select id="rc-status" data-voice="rc-status" className="zb-btn ml-auto !py-1 text-xs" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">{tx('Sab sthiti')}</option>
              <option value="open">{tx('Khule')}</option>
              {['pending', 'due_soon', 'overdue', 'completed', 'cancelled', 'disputed'].map((k) => <option key={k} value={k}>{tx(STATE_TEXT[k])}</option>)}
            </select>
          </>
        )}
      </div>

      <div className="rc-table-wrap mt-2 max-h-[60vh] overflow-auto rounded border border-zinc-800" data-testid="rc-table-wrap">
        {loading && !list ? (
          <div className="space-y-1 p-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-6 animate-pulse rounded bg-zinc-900" />)}</div>
        ) : !list?.rows.length ? (
          <Empty testid="rc-empty">{tx('Is filter mein koi record nahi.')}</Empty>
        ) : (
          <table className="rc-table w-full text-sm" data-testid="rc-table">
            <thead className="sticky top-0 z-10 bg-zinc-900 text-left text-xs text-zinc-400">
              <tr>
                {COLS[tab].map(([key, label, kind]) => (
                  <th key={key} className={`px-2 py-1.5 ${kind === 'money' || kind === 'num' ? 'text-right' : ''}`} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" data-voice="rc-sort" className="inline-flex items-center gap-1 hover:text-zinc-200" onClick={() => sortBy(key)}>{tx(label)}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => (
                <tr key={String(r.id)} className="cursor-pointer border-t border-zinc-800 hover:bg-zinc-900/60" data-testid="rc-row" data-status={String(r.status ?? '')} onClick={() => setOpen(r)}>
                  {COLS[tab].map(([key, label, kind]) => (
                    <td key={key} data-label={tx(label)} className={`px-2 py-1 ${kind === 'money' || kind === 'num' ? 'text-right font-mono' : ''} ${key === 'customer' || key === 'worker' || key === 'supplier' ? 'max-w-[220px] truncate' : ''}`}>
                      {key === COLS[tab][0][0]
                        ? <button type="button" data-voice="rc-row" className="text-left underline-offset-2 hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(r); }}>{cell(r, key, kind)}</button>
                        : cell(r, key, kind)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {list && list.pages > 1 && (
        <div className="mt-2 flex items-center justify-end gap-2 text-xs text-zinc-400" data-testid="rc-pager">
          <span>{list.total} · {tx('Panna')} {list.page}/{list.pages}</span>
          <button type="button" data-voice="rc-page-prev" className="zb-btn !py-1" disabled={list.page <= 1} onClick={() => setPage(list.page - 1)}>{tx('Pichhla')}</button>
          <button type="button" data-voice="rc-page-next" className="zb-btn !py-1" disabled={list.page >= list.pages} onClick={() => setPage(list.page + 1)}>{tx('Agla')}</button>
        </div>
      )}

      <SideSheet open={!!open} title={open ? String(open.customer || open.worker || open.supplier || open.who || '') : ''} onClose={() => setOpen(null)} testid="rc-drawer">
        {open && (
          <div className="space-y-3 text-sm">
            {(tab === 'orders' || tab === 'payments' || tab === 'activity') && open.commitment_id
              ? <CommitmentDetail commitmentId={Number(open.commitment_id)} onBack={() => setOpen(null)} onNavigate={navigate} />
              : <Facts rows={COLS[tab].map(([key, label, kind]) => [tx(label), cell(open, key, kind)])} />}
            <button type="button" data-voice="rc-open-module" className="zb-btn zb-btn-primary" onClick={() => {
              const row = open; setOpen(null);
              if (row.commitment_id && tab !== 'workers' && tab !== 'suppliers') openOrder(Number(row.commitment_id));
              else if (tab === 'workers') { navigate('worker-wages'); window.setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:worker-open', { detail: { worker_id: row.id } })), 200); }
              else if (tab === 'suppliers') navigate('bill-check');
              else navigate('promise-ledger');
            }}>{tx('Module mein kholo')}</button>
          </div>
        )}
      </SideSheet>
    </div>
  );
};
