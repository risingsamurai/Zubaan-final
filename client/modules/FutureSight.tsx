// client/modules/FutureSight.tsx — which orders may be late, and why. One row per order: due date, the likely date
// (computed by the server from the late part, "anumaan"), the reason and a suggested action. Links to ChainMind.
import React, { useCallback, useEffect, useState } from 'react';
import { useDataChanged } from '../voice/dataChanged.js';
import { linkUi, tx, getUiLang } from '@zubaan/shared';
import { shortDay } from './ChainMind.js';

interface Risk {
  id: number; name: string; item: string; due: string | null; likely: string | null; days_late: number; part: string; supplier: string | null;
  reason: { en: string; hi: string }; action: { en: string; hi: string; kind: 'tell_customer' | 'call_supplier' | 'watch' };
}

export const FutureSight: React.FC<{ language?: string; onOpenOrder?: (id: number) => void; onOpenChainMind?: () => void }> = ({ language, onOpenOrder, onOpenChainMind }) => {
  const [risks, setRisks] = useState<Risk[]>([]);
  const [unlinked, setUnlinked] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const en = getUiLang() === 'en';

  const refresh = useCallback(() => {
    fetch('/api/chain').then((r) => r.json()).then((d) => { setRisks(d.risks || []); setUnlinked(d.unlinked_late || []); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  const openWhatsApp = async (orderId: number) => {
    const w = window.open('', '_blank');
    try { const d = await (await fetch(`/api/whatsapp/${orderId}`)).json(); if (w && d.wa_url) w.location.href = d.wa_url; else w?.close(); } catch { w?.close(); }
  };
  const latest = risks.reduce((m, r) => Math.max(m, r.days_late), 0);

  return (
    <div className="zb-page" data-testid="futuresight-page">
      <header className="zb-head">
        <div>
          <h2 className="zb-title">FutureSight</h2>
          <p className="zb-sub">{tx('Kaunse order late ho sakte hain, aur kyun (anumaan)')}</p>
        </div>
        <div className="zb-actions">
          <button type="button" data-voice="fs-open-chainmind" className="zb-btn" onClick={() => onOpenChainMind?.()}>{tx('ChainMind dekho')} →</button>
        </div>
      </header>

      <dl className="zb-metrics" data-testid="fs-metrics">
        <div><dt>{tx('Risk mein orders')}</dt><dd className={risks.length ? 'zb-bad' : ''}>{risks.length}</dd></div>
        <div><dt>{tx('Sabse zyada deri')}</dt><dd>{latest ? `${latest} ${tx('din')}` : '—'}</dd></div>
        <div><dt>{tx('Late parts, bina order')}</dt><dd>{unlinked.length}</dd></div>
      </dl>

      {loaded && risks.length === 0 ? (
        <p className="zb-empty" data-testid="fs-empty">{tx('Koi order risk mein nahi dikhta. Part late ho to boliye: "zari 3 din late hai"')}</p>
      ) : (
        <div className="zb-table-wrap">
          <table className="zb-table" data-testid="fs-table">
            <thead>
              <tr><th>{tx('Grahak')}</th><th>{tx('Tareekh')}</th><th>{tx('Anumaan tareekh')}</th><th>{tx('Kaaran')}</th><th>{tx('Sujhaav')}</th><th aria-label="actions" /></tr>
            </thead>
            <tbody>
              {risks.map((r) => (
                <tr key={r.id} data-testid="fs-row">
                  <td><button type="button" data-voice="fs-open-row" className="zb-link" onClick={() => onOpenOrder?.(r.id)}>{r.name}</button>{r.item && <span className="text-gray-500"> · {r.item}</span>}</td>
                  <td>{shortDay(r.due)}</td>
                  <td className="zb-bad">{r.likely ? `${shortDay(r.likely)}${r.days_late > 0 ? ` (+${r.days_late})` : ''}` : tx('Pata nahi')}</td>
                  <td className="zb-wrap" data-testid="fs-reason">{en ? r.reason.en : r.reason.hi}</td>
                  <td className="zb-wrap" data-testid="fs-action">{en ? r.action.en : r.action.hi}</td>
                  <td className="zb-row-actions">
                    {r.action.kind === 'tell_customer' && <button type="button" data-voice="fs-notify" className="zb-link" onClick={() => void openWhatsApp(r.id)}>WhatsApp</button>}
                    <button type="button" data-voice="fs-open-order" className="zb-link" onClick={() => onOpenOrder?.(r.id)}>{linkUi(language, 'openOrder')} →</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {unlinked.length > 0 && <p className="zb-note" data-testid="fs-unlinked">{tx('Yeh late parts kisi order se jude nahi:')} {unlinked.join(', ')}</p>}
    </div>
  );
};
