// client/src/SaakhPublicPage.tsx — /saakh/<token>: the shared Saakh record (aggregates only, read-only).
// Visitor language from the browser, with a switch. No voice session and no data beyond the snapshot.
import React, { useEffect, useState } from 'react';
import { saakhText } from '@zubaan/shared';
import { SaakhReportView, type SaakhReportData } from '../modules/SaakhReport.js';

const LANGS = [['hi', 'हिंदी'], ['en', 'English'], ['kn', 'ಕನ್ನಡ'], ['mr', 'मराठी']] as const;

export const SaakhPublicPage: React.FC = () => {
  const token = window.location.pathname.split('/')[2] || '';
  const guess = (navigator.language || 'hi').slice(0, 2);
  const [lang, setLang] = useState<string>(LANGS.some(([l]) => l === guess) ? guess : 'hi');
  const [data, setData] = useState<{ report: SaakhReportData; expires_at: string } | null>(null);
  const [err, setErr] = useState<{ error: string; next_step?: string } | null>(null);

  useEffect(() => {
    fetch(`/api/saakh/public/${encodeURIComponent(token)}`)
      .then(async (r) => { const j = await r.json(); if (r.ok) setData(j); else setErr(j); })
      .catch(() => setErr({ error: 'SAAKH_OFFLINE', next_step: 'Check the internet connection and reload.' }));
  }, [token]);

  const pill = (l: string) => `rounded-full border px-2 py-0.5 text-xs ${lang === l ? 'border-zinc-300 text-white' : 'border-[#333] text-zinc-400'}`;

  return (
    <main className="min-h-screen bg-[#0E0E0E] px-5 py-8 text-zinc-200">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex justify-end gap-1 print:hidden">
          <button type="button" data-voice="saakh-pub-hi" onClick={() => setLang('hi')} className={pill('hi')}>हिंदी</button>
          <button type="button" data-voice="saakh-pub-en" onClick={() => setLang('en')} className={pill('en')}>English</button>
          <button type="button" data-voice="saakh-pub-kn" onClick={() => setLang('kn')} className={pill('kn')}>ಕನ್ನಡ</button>
          <button type="button" data-voice="saakh-pub-mr" onClick={() => setLang('mr')} className={pill('mr')}>मराठी</button>
        </div>
        {err && (
          <div data-testid="saakh-public-error" data-code={err.error} className="rounded-lg border border-amber-500/50 p-4 text-sm text-amber-200">
            <p>{saakhText(lang, err.error === 'SAAKH_EXPIRED' ? 'expired' : 'notFound')}</p>
            <p className="mt-1 text-xs text-zinc-400">{err.error}{err.next_step ? ` — ${err.next_step}` : ''}</p>
          </div>
        )}
        {data && <SaakhReportView r={data.report} lang={lang} footer={saakhText(lang, 'sharedFooter', { date: data.expires_at.slice(0, 10) })} />}
      </div>
    </main>
  );
};
