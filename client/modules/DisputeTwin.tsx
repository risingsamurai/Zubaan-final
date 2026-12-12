// client/modules/DisputeTwin.tsx — Panch page: one dispute, shown neutrally side by side. The record (the order's
// hash-chained events, checked), the owner's version and what the customer said, with code-made findings and at most
// 3 suggestions. Nothing here decides who is right: a suggestion becomes a settlement only through Panch, with both
// sides' "haan". Closing a case is proposed and needs the owner's yes; the order record does not change.
import React, { useCallback, useEffect, useState } from 'react';
import { useDataChanged } from '../voice/dataChanged.js';
import { linkUi, tx } from '@zubaan/shared';
import { ClipPlayer } from '../ui/ClipPlayer.js';
import { PRESENT_PROPOSAL_EVENT } from '../ui/MemoryCard.js';
import { shortDay } from './ChainMind.js';

interface Side { total: number | null; paid: number | null; balance: number | null; date: string | null; note: string | null }
interface View {
  id: number; commitment_id: number; status: string; created_at: string; customer_name: string; item: string | null; guest_token: string | null;
  record: { total: number; paid: number; balance: number; delivery_date: string | null; chain_ok: boolean };
  owner: Side; customer: Side;
  customer_clip: { id: number; sha256: string; created_at: string; transcript: string | null; duration_ms: number | null } | null;
  findings: Array<{ topic: string; code: string; line: string }>;
  options: Array<{ kind: string; amount: number; new_balance: number; above_limit: boolean; line: string }>;
  settlements: Array<{ id: number; kind?: string; amount?: number; created_at: string }>;
}

const inr = (n: number | null | undefined) => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
const when = (iso: string) => { try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } };

export const DisputeTwin: React.FC<{ language?: string; onOpenOrder?: (id: number) => void; focusDisputeId?: number | null }> = ({ language, onOpenOrder, focusDisputeId }) => {
  const [items, setItems] = useState<View[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selId, setSelId] = useState<number | null>(null);
  const [err, setErr] = useState('');

  const refresh = useCallback(() => {
    fetch('/api/disputes/view').then((r) => r.json()).then((d) => { setItems(d.items || []); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);
  useEffect(() => { if (focusDisputeId) setSelId(focusDisputeId); }, [focusDisputeId]);

  const open = items.filter((x) => x.status === 'open');
  const sel = items.find((x) => x.id === selId) || open[0] || items[0] || null;

  const proposeClose = async (id: number) => {
    setErr('');
    try {
      const r = await fetch(`/api/disputes/${id}/close-proposal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner_id: 1, language }) });
      const d = await r.json();
      if (!r.ok || !d.proposal) { setErr(`${d.message || ''} ${d.next_step || ''}`.trim()); return; }
      window.dispatchEvent(new CustomEvent(PRESENT_PROPOSAL_EVENT, { detail: d.proposal })); // Haan/Nahi card; closed after the yes
    } catch { setErr(tx('Server se jawab nahi aaya. Phir se dabayein.')); }
  };
  const callPanch = (name: string) => window.dispatchEvent(new CustomEvent('zubaan:panch-open', { detail: { name } }));

  const rows: Array<{ k: string; label: string; rec: string; own: string; cust: string }> = sel ? [
    { k: 'total', label: tx('Kul'), rec: inr(sel.record.total), own: inr(sel.owner.total), cust: inr(sel.customer.total) },
    { k: 'paid', label: tx('Diya'), rec: inr(sel.record.paid), own: inr(sel.owner.paid), cust: inr(sel.customer.paid) },
    { k: 'balance', label: tx('Baaki'), rec: inr(sel.record.balance), own: inr(sel.owner.balance), cust: inr(sel.customer.balance) },
    { k: 'date', label: tx('Delivery'), rec: sel.record.delivery_date ? shortDay(sel.record.delivery_date) : '—', own: sel.owner.date ? shortDay(sel.owner.date) : '—', cust: sel.customer.date ? shortDay(sel.customer.date) : '—' },
  ] : [];
  const differs = (r: { rec: string; own: string; cust: string }) => (r.own !== '—' && r.own !== r.rec) || (r.cust !== '—' && r.cust !== r.rec);

  return (
    <div className="zb-page" data-testid="panch-page">
      <header className="zb-head">
        <div>
          <h2 className="zb-title">DisputeTwin · Panch</h2>
          <p className="zb-sub">{tx('Record aur dono ki baat aamne-saamne')}</p>
        </div>
        <div className="zb-actions">
          {sel && sel.status === 'open' && (
            <button type="button" data-voice="dt-propose" className="zb-btn" onClick={() => callPanch(sel.customer_name)}>{tx('Panch bulao')}</button>
          )}
        </div>
      </header>

      <div className="zb-metrics" data-testid="dt-metrics">
        <div><b>{open.length}</b><span>{tx('Khule vivaad')}</span></div>
        <div><b>{items.length - open.length}</b><span>{tx('Band')}</span></div>
      </div>

      <p className="zb-note" data-testid="dt-neutral">{tx('Yeh jo kaha gaya uska record hai; kaun sahi hai, yeh Zubaan tay nahi karta. Panch sirf sujhaav deta hai; aap aur grahak tay karte hain.')}</p>

      {loaded && items.length === 0 && (
        <div className="zb-empty" data-testid="dt-empty">
          {tx('Koi vivaad nahi. Jab grahak link par "Nahi" kahe, woh yahan aata hai.')}
        </div>
      )}

      {items.length > 1 && (
        <div className="flex flex-wrap gap-2" data-testid="dt-cases">
          {items.map((d) => (
            <button
              key={d.id}
              type="button"
              data-voice="dt-select-case"
              data-dispute-id={d.id}
              aria-pressed={sel?.id === d.id}
              onClick={() => setSelId(d.id)}
              className={`zb-chip ${sel?.id === d.id ? 'zb-chip-wait' : ''}`}
            >
              {d.customer_name}{d.status !== 'open' ? ` · ${tx('band')}` : ''}
            </button>
          ))}
        </div>
      )}

      {sel && (
        <section className="space-y-3" data-testid="dt-case" data-dispute-id={sel.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-white">{sel.customer_name}{sel.item ? ` · ${sel.item}` : ''}</h3>
            <span className={`zb-chip ${sel.record.chain_ok ? 'zb-chip-ok' : 'zb-chip-bad'}`} data-testid="dt-chain">
              {sel.record.chain_ok ? tx('Record ki jaanch theek') : tx('Record ki jaanch fail')}
            </span>
          </div>

          <div className="zb-table-wrap">
            <table className="zb-table" data-testid="dt-side-by-side">
              <thead>
                <tr><th></th><th>{tx('Record')}</th><th>{linkUi(language, 'ownerVersion')}</th><th>{linkUi(language, 'customerVersion')}</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.k} data-differs={differs(r) ? '1' : '0'}>
                    <td className="text-gray-400">{r.label}</td>
                    <td className="tabular-nums">{r.rec}</td>
                    <td className="tabular-nums" data-testid={`dt-owner-${r.k}`}>{r.own}</td>
                    <td className="tabular-nums" data-testid={`dt-customer-${r.k}`}>{r.cust}{differs(r) && r.cust !== '—' && r.cust !== r.rec ? ' •' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(sel.customer.note || sel.customer_clip) && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2" data-testid="dt-customer-said">
              <div className="text-xs uppercase tracking-wide text-gray-400">{tx('Grahak ne kaha')}</div>
              {sel.customer.note && <p className="text-[14px] text-gray-100 mt-1">“{sel.customer.note}”</p>}
              {sel.customer_clip && (
                <ClipPlayer
                  src={`/api/audio/${sel.customer_clip.sha256}`}
                  recordingId={sel.customer_clip.id}
                  durationMs={sel.customer_clip.duration_ms}
                  transcript={sel.customer_clip.transcript}
                  whoLabel={tx('Grahak ki awaaz')}
                  whenLabel={when(sel.customer_clip.created_at)}
                  labels={{ play: tx('Chalao'), pause: tx('Roko'), heard: tx('Suna gaya:') }}
                />
              )}
            </div>
          )}

          {sel.findings.length > 0 && (
            <div data-testid="dt-findings">
              <div className="text-xs uppercase tracking-wide text-gray-400 mb-1">{tx('Record kya kehta hai')}</div>
              <ul className="space-y-1 text-[14px] text-gray-200">{sel.findings.map((f, i) => <li key={i}>• {f.line}</li>)}</ul>
            </div>
          )}

          {sel.status === 'open' && sel.options.length > 0 && (
            <div data-testid="dt-options">
              <div className="text-xs uppercase tracking-wide text-gray-400 mb-1">{tx('Sujhaav (aap aur grahak tay karte hain)')}</div>
              <ol className="space-y-1 text-[14px] text-gray-200 list-decimal pl-5">{sel.options.map((o, i) => <li key={i} data-kind={o.kind}>{o.line}</li>)}</ol>
            </div>
          )}

          {sel.settlements.length > 0 && (
            <div className="text-[13px] text-gray-400" data-testid="dt-settlements">
              {tx('Samjhaute')}: {sel.settlements.map((x) => `${when(x.created_at)}${x.amount ? ` · ${inr(x.amount)}` : ''}`).join('; ')}
            </div>
          )}

          <div className="zb-row-actions">
            {sel.status === 'open' && (
              <button type="button" data-voice="dt-close" className="zb-btn" onClick={() => proposeClose(sel.id)}>{tx('Case band karo')}</button>
            )}
            {sel.guest_token && (
              <a href={`/c/${sel.guest_token}`} target="_blank" rel="noreferrer" data-voice="dt-guest-link" className="zb-link">{linkUi(language, 'customerLink')} →</a>
            )}
            <button type="button" data-voice="dt-open-order" className="zb-btn" onClick={() => onOpenOrder?.(sel.commitment_id)}>{linkUi(language, 'openOrder')} →</button>
          </div>
          {err && <p className="zb-bad text-[13px]" data-testid="dt-error">{err}</p>}
        </section>
      )}
    </div>
  );
};
