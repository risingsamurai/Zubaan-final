// client/modules/SaakhReport.tsx — the Saakh report body, used by the owner screen and the public
// /saakh/<token> page. It only displays numbers the server computed; nothing is calculated here.
import React, { useState } from 'react';
import { saakhText } from '@zubaan/shared';

export interface SaakhReportData {
  months: number; from: string; to: string; generated_at: string; demo: boolean;
  monthly: Array<{ month: string; income: number }>;
  income_total: number; orders: number; customers: number; repeat_customers: number; repeat_pct: number | null;
  on_time: { due: number; paid_on_time: number; pct: number | null };
  avg_order_value: number | null; outstanding: number; months_active: number;
  haan_confirmed: number; customer_voice_confirmed: number;
  chain: { entries: number; orders: number; ok: boolean; breaks: number | Array<{ commitment_id: number; version: number | null }> };
  hisaab_all: number; events_income_all: number;
}

const rs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const MONTHS: Record<string, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  kn: ['ಜನ', 'ಫೆಬ್ರ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿ', 'ಮೇ', 'ಜೂನ್', 'ಜುಲೈ', 'ಆಗ', 'ಸೆಪ್ಟೆಂ', 'ಅಕ್ಟೋ', 'ನವೆಂ', 'ಡಿಸೆಂ'],
  mr: ['जाने', 'फेब्रु', 'मार्च', 'एप्रि', 'मे', 'जून', 'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें'],
};
export const monthLabel = (key: string, lang: string) => `${(MONTHS[lang.slice(0, 2)] || MONTHS.en)[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;

export function chainLine(r: SaakhReportData, lang: string): string {
  const b = Array.isArray(r.chain.breaks) ? r.chain.breaks.length : r.chain.breaks;
  return r.chain.ok ? saakhText(lang, 'chainOk', { n: r.chain.entries }) : saakhText(lang, 'chainBroken', { n: r.chain.entries, b });
}

/** The ~15 second spoken summary: a template; every number from the server. */
export function saakhSummary(r: SaakhReportData, lang: string): string {
  return saakhText(lang, 'summary', {
    months: r.months, income: Math.round(r.income_total).toLocaleString('en-IN'), orders: r.orders, customers: r.customers,
    repeat: r.repeat_pct ?? 0, outstanding: Math.round(r.outstanding).toLocaleString('en-IN'), chain: chainLine(r, lang),
  });
}

/** Monthly income: one series, one hue; hover shows the exact value; a table carries the same numbers. */
const IncomeBars: React.FC<{ r: SaakhReportData; lang: string }> = ({ r, lang }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...r.monthly.map((m) => m.income));
  return (
    <div data-testid="saakh-bars">
      <div className="relative flex h-40 items-end gap-[2px] border-b border-[#3A3A3A] saakh-axis" role="img"
        aria-label={r.monthly.map((m) => `${monthLabel(m.month, lang)} ${rs(m.income)}`).join(', ')}>
        {r.monthly.map((m, i) => (
          <div key={m.month} className="relative flex h-full flex-1 items-end justify-center"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <div className="w-full max-w-[40px] rounded-t-[4px] bg-[#4C9F7A] saakh-bar" style={{ height: `${(m.income / max) * 100}%`, minHeight: m.income > 0 ? 2 : 0 }} />
            {hover === i && (
              <div className="absolute bottom-full mb-1 whitespace-nowrap rounded bg-[#222] px-2 py-1 text-xs text-zinc-100 shadow print:hidden">
                {monthLabel(m.month, lang)} · {rs(m.income)}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-xs text-zinc-500 saakh-muted">
        {r.monthly.map((m) => <div key={m.month} className="flex-1 text-center">{monthLabel(m.month, lang)}</div>)}
      </div>
      <table className="mt-3 w-full text-xs saakh-table" data-testid="saakh-table">
        <tbody>
          {r.monthly.map((m) => (
            <tr key={m.month} className="border-b border-[#222]">
              <td className="py-0.5 text-zinc-400 saakh-muted">{monthLabel(m.month, lang)}</td>
              <td className="py-0.5 text-right tabular-nums text-zinc-200">{rs(m.income)}</td>
            </tr>
          ))}
          <tr><td className="pt-1 text-zinc-400 saakh-muted">∑</td><td className="pt-1 text-right font-semibold tabular-nums text-zinc-100">{rs(r.income_total)}</td></tr>
        </tbody>
      </table>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string; def: string; id: string }> = ({ label, value, def, id }) => (
  <div className="rounded-lg border border-[#262626] p-3 saakh-card" data-testid={`saakh-${id}`}>
    <div className="text-xs text-zinc-400 saakh-muted">{label}</div>
    <div className="text-xl font-semibold tabular-nums text-white">{value}</div>
    <div className="mt-1 text-xs leading-snug text-zinc-500 saakh-muted">{def}</div>
  </div>
);

export const SaakhReportView: React.FC<{ r: SaakhReportData; lang: string; footer?: string }> = ({ r, lang, footer }) => {
  const T = (k: Parameters<typeof saakhText>[1], v?: Record<string, string | number>) => saakhText(lang, k, v);
  const breaks = Array.isArray(r.chain.breaks) ? r.chain.breaks : [];
  return (
    <article id="saakh-print" data-testid="saakh-report" data-lang={lang} className="space-y-5 text-zinc-200">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="hidden text-2xl font-semibold text-white print:block">{T('title')}</h2>
          <p className="text-xs text-zinc-400 saakh-muted">{T('subtitle', { months: r.months, from: r.from, to: r.to })}</p>
        </div>
        {r.demo && <span data-testid="saakh-demo-badge" className="rounded-full border border-amber-500/60 px-2 py-0.5 text-xs text-amber-300">{T('demoBadge')}</span>}
      </header>

      <section>
        <h3 className="mb-2 text-sm text-zinc-300">{T('m.income')}</h3>
        <IncomeBars r={r} lang={lang} />
        <p className="mt-1 text-xs text-zinc-500 saakh-muted">{T('d.income')}</p>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Metric id="orders" label={T('m.orders')} value={String(r.orders)} def={T('d.orders')} />
        <Metric id="customers" label={T('m.customers')} value={String(r.customers)} def={T('d.customers')} />
        <Metric id="repeat" label={T('m.repeat')} value={r.repeat_pct == null ? '—' : `${r.repeat_pct}% (${r.repeat_customers})`} def={T('d.repeat')} />
        <Metric id="ontime" label={T('m.onTime')} value={r.on_time.pct == null ? T('noDueDates') : `${r.on_time.pct}% (${r.on_time.paid_on_time}/${r.on_time.due})`} def={T('d.onTime')} />
        <Metric id="aov" label={T('m.aov')} value={r.avg_order_value == null ? '—' : rs(r.avg_order_value)} def={T('d.aov')} />
        <Metric id="outstanding" label={T('m.outstanding')} value={rs(r.outstanding)} def={T('d.outstanding')} />
        <Metric id="months-active" label={T('m.monthsActive')} value={`${r.months_active} / ${r.months}`} def={T('d.monthsActive')} />
        <Metric id="haan" label={T('m.haan')} value={String(r.haan_confirmed)} def={T('d.haan')} />
        <Metric id="customer-voice" label={T('m.customerVoice')} value={String(r.customer_voice_confirmed)} def={T('d.customerVoice')} />
      </section>

      <section className="rounded-lg border border-[#262626] p-3 saakh-card" data-testid="saakh-chain" data-ok={String(r.chain.ok)}>
        <div className="text-xs text-zinc-400 saakh-muted">{T('m.chain')}</div>
        <div className={`text-base font-semibold ${r.chain.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{r.chain.ok ? '✓ ' : ''}{chainLine(r, lang)}</div>
        {breaks.length > 0 && (
          <ul className="mt-1 text-xs text-amber-200">{breaks.map((b) => <li key={`${b.commitment_id}-${b.version}`}>#{b.commitment_id} · v{b.version ?? '?'}</li>)}</ul>
        )}
        <div className="mt-1 text-xs text-zinc-500 saakh-muted">{T('d.chain')}</div>
      </section>

      <footer className="space-y-1 border-t border-[#262626] pt-3 text-xs text-zinc-300">
        <p data-testid="saakh-fixed-note">{T('fixedNote')}</p>
        <p className="text-zinc-500 saakh-muted">{T('notAdvice')}</p>
        {footer && <p className="text-zinc-500 saakh-muted">{footer}</p>}
      </footer>
    </article>
  );
};
