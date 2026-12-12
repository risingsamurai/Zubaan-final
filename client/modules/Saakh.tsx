// client/modules/Saakh.tsx — owner screen for the Saakh report. App owns the state (voice drives it);
// every control here calls the same handler a voice command does.
import React from 'react';
import { saakhText, SAAKH_SHARE_DAYS, tx } from '@zubaan/shared';
import { SaakhReportView, type SaakhReportData } from './SaakhReport.js';
import { PageHead, Metrics, rupees } from '../ui/Page';

export interface SaakhShareInfo { url: string; expires_at: string; warning: 'local' | 'tunnel' | null }
export type SaakhAction =
  | { kind: 'months'; months: number } | { kind: 'lang'; lang: 'en' | 'hi' | 'kn' | 'mr' }
  | { kind: 'share' } | { kind: 'revoke' } | { kind: 'print' } | { kind: 'read' };

export const Saakh: React.FC<{
  report: SaakhReportData | null;
  error: string | null;
  reportLang: string;
  months: number;
  share: SaakhShareInfo | null;
  pendingShare: boolean;
  onAction: (a: SaakhAction) => void;
  onConfirmShare: (yes: boolean) => void;
}> = ({ report, error, reportLang, months, share, pendingShare, onAction, onConfirmShare }) => {
  const T = (k: Parameters<typeof saakhText>[1], v?: Record<string, string | number>) => saakhText(reportLang, k, v);
  const btn = 'zb-btn';
  const wa = share ? `https://wa.me/?text=${encodeURIComponent(`${T('title')}: ${share.url}`)}` : '';
  return (
    <div className="zb-page" data-testid="saakh-screen">
      <div className="print:hidden"><PageHead title={tx('Saakh')} sub={tx("Bank ya udhaar dene wale ko dikhane layak dukaan ka record; sirf jod, koi naam ya phone nahi.")} /></div>
      {report && <div className="print:hidden"><Metrics testid="saakh-metrics" items={[
        { label: tx("Kul aay"), value: rupees(report.income_total), tone: "ok" },
        { label: tx("Kul order"), value: report.orders },
        { label: tx("Samay par bhugtan"), value: report.on_time.pct != null ? report.on_time.pct + "%" : "—" },
        { label: tx("Baaki udhaar"), value: rupees(report.outstanding), tone: report.outstanding ? "wait" : undefined },
      ]} /></div>}
      <div className="zb-actions print:hidden">
        <button type="button" data-voice="saakh-m3" onClick={() => onAction({ kind: 'months', months: 3 })}
          className={`${btn} ${months === 3 ? 'zb-card-on text-white' : ''}`}>{T('period', { months: 3 })}</button>
        <button type="button" data-voice="saakh-m6" onClick={() => onAction({ kind: 'months', months: 6 })}
          className={`${btn} ${months === 6 ? 'zb-card-on text-white' : ''}`}>{T('period', { months: 6 })}</button>
        <button type="button" data-voice="saakh-m12" onClick={() => onAction({ kind: 'months', months: 12 })}
          className={`${btn} ${months === 12 ? 'zb-card-on text-white' : ''}`}>{T('period', { months: 12 })}</button>
        <button type="button" data-voice="saakh-lang" className={btn}
          onClick={() => onAction({ kind: 'lang', lang: reportLang.startsWith('en') ? 'hi' : 'en' })}>{reportLang.startsWith('en') ? 'हिंदी' : 'English'}</button>
        <button type="button" data-voice="saakh-read" className={btn} onClick={() => onAction({ kind: 'read' })}>{tx("Sunao")}</button>
        <button type="button" data-voice="saakh-print" className={btn} onClick={() => onAction({ kind: 'print' })}>{tx("Print karo")}</button>
        <button type="button" data-voice="saakh-share" className={btn} onClick={() => onAction({ kind: 'share' })}>{tx("Share karo")}</button>
        {share && <button type="button" data-voice="saakh-revoke" className={btn} onClick={() => onAction({ kind: 'revoke' })}>{tx("Link band karo")}</button>}
      </div>

      {pendingShare && (
        <div className="rounded-lg border border-amber-500/50 bg-[#1b1608] p-3 text-sm text-amber-100 print:hidden" data-testid="saakh-ask-share">
          <p>{T('askShare', { days: SAAKH_SHARE_DAYS })}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" data-voice="saakh-share-yes" className={btn} onClick={() => onConfirmShare(true)}>{tx("Haan")}</button>
            <button type="button" data-voice="saakh-share-no" className={btn} onClick={() => onConfirmShare(false)}>{tx("Nahi")}</button>
          </div>
        </div>
      )}

      {share && (
        <div className="rounded-lg border border-[#2F2F2F] p-3 text-xs text-zinc-300 print:hidden" data-testid="saakh-share-info">
          <div className="break-all font-mono text-zinc-100" data-testid="saakh-share-url">{share.url}</div>
          <div className="mt-1 text-zinc-500">{T('sharedFooter', { date: share.expires_at.slice(0, 10) })}</div>
          {share.warning && <div className="mt-1 text-amber-300" data-testid="saakh-share-warning">{T(share.warning === 'local' ? 'localWarn' : 'tunnelWarn')}</div>}
          <a href={wa} target="_blank" rel="noreferrer" data-voice="saakh-whatsapp" className={`${btn} mt-2 inline-block`}>WhatsApp</a>
        </div>
      )}

      {error && <p className="text-sm text-amber-300" data-testid="saakh-error">{error}</p>}
      {report ? <SaakhReportView r={report} lang={reportLang} /> : !error && <p className="text-sm text-zinc-500">…</p>}
    </div>
  );
};
