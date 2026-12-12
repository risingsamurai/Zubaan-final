// client/modules/DailyHisaab.tsx — today's money. Metric strip (Collected today · To collect · New orders · Payments,
// the same code-made numbers the voice tools speak), then today's entries (new orders with their advance, payments).
// The Galla count and the week/month totals sit in one quiet line each. A row opens its order.
import React, { useCallback, useEffect, useState } from 'react';
import { useDataChanged } from '../voice/dataChanged.js';
import { tx, gallaText, rupeesText, getUiLang } from '@zubaan/shared';
import { PageHead, Metrics, Empty, Chip, rupees } from '../ui/Page';

type Entry = { commitment_id: number; name: string; item: string; kind: 'order' | 'payment'; amount: number; at: string };
type Summary = { collected_today: number; to_collect: number; new_orders_today: number; payments_today: number };

const timeOf = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(getUiLang() === 'en' ? 'en-IN' : 'hi-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
};

export const DailyHisaab: React.FC<{ onOpenSaakh?: () => void; onOpenGalla?: () => void; onOpenOrder?: (id: number) => void }> = ({ onOpenSaakh, onOpenGalla, onOpenOrder }) => {
  // Same server functions that answer "aaj kitna kamaya" by voice (advances + payments, IST ranges)
  const [byRange, setByRange] = useState<Record<string, number> | null>(null);
  const [sum, setSum] = useState<Summary | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  // Galla Milan: today's cash count, if any (same receipts as the rows below)
  const [galla, setGalla] = useState<{ closing: { counted: number; expected: number; gap: number; status: string } | null } | null>(null);

  const refresh = useCallback(() => {
    fetch('/api/hisaab').then((r) => r.json()).then(setByRange).catch(() => {});
    fetch(`/api/summary?lang=${getUiLang()}`).then((r) => r.json()).then((d) => setSum(d.hisaab || null)).catch(() => {});
    fetch('/api/hisaab/entries').then((r) => r.json()).then((d) => setEntries(d.entries || [])).catch(() => setEntries([]));
    fetch('/api/galla/today').then((r) => r.json()).then(setGalla).catch(() => {});
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  const collected = byRange ? byRange.today : sum?.collected_today;

  return (
    <div className="zb-page" data-testid="hisaab-page">
      <PageHead
        title={tx('Daily Hisaab (Aaj Ka Hisaab)')}
        sub={tx('Kewal real data records se ganana kiya gaya hisaab.')}
        actions={<>
          {onOpenGalla && <button type="button" data-voice="dh-galla" onClick={onOpenGalla} className="zb-btn">{tx('Galla Milan')}</button>}
          {onOpenSaakh && <button type="button" data-voice="dh-saakh" onClick={onOpenSaakh} className="zb-btn">{tx('Saakh report')}</button>}
        </>}
      />

      <Metrics testid="dh-metrics" items={[
        { label: tx('Aaj aaye'), value: collected === undefined ? '—' : rupees(collected), tone: collected ? 'ok' : undefined, testid: 'hisaab-today' },
        { label: tx('Lena baaki'), value: sum ? rupees(sum.to_collect) : '—', tone: sum && sum.to_collect > 0 ? 'wait' : undefined },
        { label: tx('Naye order'), value: sum ? sum.new_orders_today : '—' },
        { label: tx('Payment aaye'), value: sum ? sum.payments_today : '—' },
      ]} />

      <p className="text-[13px] text-zinc-400" data-testid="hisaab-galla" data-status={galla?.closing?.status || 'none'}>
        {galla?.closing
          ? gallaText(getUiLang(), 'hisaabRow', { counted: rupeesText(galla.closing.counted), expected: rupeesText(galla.closing.expected), gap: rupeesText(galla.closing.gap) })
          : gallaText(getUiLang(), 'notCountedToday')}
      </p>

      <h3 className="zb-section">{tx('Aaj ki entries')}</h3>
      {entries === null ? null : entries.length === 0 ? (
        <Empty testid="dh-empty">{tx('Aaj abhi koi entry nahi. Boliye: "Meena ne 500 diye" ya "naya order".')}</Empty>
      ) : (
        <>
          <div className="zb-table-wrap zb-wide">
            <table className="zb-table" data-testid="dh-entries">
              <thead><tr><th>{tx('Samay')}</th><th>{tx('Grahak')}</th><th>{tx('Item')}</th><th>{tx('Kya')}</th><th className="zb-num">{tx('Raqam')}</th></tr></thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={`${e.commitment_id}-${i}`} className="zb-click" data-voice="dh-entry" data-testid="dh-entry" onClick={() => onOpenOrder?.(e.commitment_id)}>
                    <td className="text-gray-400">{timeOf(e.at)}</td>
                    <td className="font-medium text-white">{e.name}</td>
                    <td className="text-gray-400">{e.item || '—'}</td>
                    <td><Chip tone={e.kind === 'payment' ? 'ok' : undefined}>{e.kind === 'payment' ? tx('Payment') : tx('Naya order')}</Chip></td>
                    <td className="zb-num zb-ok">{rupees(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="zb-compact">
            {entries.map((e, i) => (
              <button key={`${e.commitment_id}-${i}`} type="button" className="zb-crow" data-voice="dh-entry" onClick={() => onOpenOrder?.(e.commitment_id)}>
                <span className="zb-c1"><span className="font-medium">{e.name}</span><span className="text-gray-400"> · {e.item || '—'}</span></span>
                <span className="zb-c2 zb-ok">{rupees(e.amount)}</span>
                <span className="zb-c3">{timeOf(e.at)}</span>
                <span className="zb-c4"><Chip tone={e.kind === 'payment' ? 'ok' : undefined}>{e.kind === 'payment' ? tx('Payment') : tx('Naya order')}</Chip></span>
              </button>
            ))}
          </div>
        </>
      )}

      {byRange && (
        <p className="text-[13px] text-zinc-400 tabular-nums" data-testid="hisaab-ranges">
          {([['this_week', 'Is hafte'], ['this_month', 'Is mahine'], ['all', 'Ab tak']] as const).map(([k, label], i) => (
            <span key={k} data-testid={`hisaab-${k}`}>{i ? ' · ' : ''}{tx(label)} <span className="text-zinc-200">{rupees(byRange[k])}</span></span>
          ))}
        </p>
      )}
    </div>
  );
};
