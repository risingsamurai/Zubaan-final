// client/src/WorkerLinkPage.tsx — the worker's own page (/w/<token>): his entries, advances, payments and the amount
// due for one week, in HIS language. Two big buttons, an optional typed note. No login, no audio, no microphone.
import React, { useEffect, useState } from 'react';
import { workerPageText, wageMoney, REVIEWED_WORKER_LANGS, workerLang } from '@zubaan/shared';
import './index.css';

interface View {
  name: string; language: string; shop: string; from: string; to: string; status: string; note: string | null;
  entries: Array<{ id: number; date: string; task: string; quantity: number; rate: number; amount: number }>;
  advances: Array<{ id: number; date: string; amount: number }>; payments: Array<{ id: number; date: string; amount: number }>;
  totals: { work: number; advances: number; paid: number; owed: number };
}

export const WorkerLinkPage: React.FC = () => {
  const token = window.location.pathname.split('/w/')[1]?.split(/[/?#]/)[0] || '';
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/worker-link/${token}`).then(async (r) => { const j = await r.json(); if (!r.ok) setErr(j.message || 'Not valid'); else { setV(j); if (j.status !== 'pending') setDone(j.status); } }).catch(() => setErr('Not valid'));
  }, [token]);
  const t = (k: string) => workerPageText(v?.language || 'hi', k);
  const answer = async (status: 'confirmed' | 'disputed') => {
    const r = await fetch(`/api/worker-link/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, note }) });
    if (r.ok) setDone(status);
  };
  if (err) return <main className="min-h-screen bg-zinc-950 p-6 text-zinc-200" data-testid="wl-error">{err}</main>;
  if (!v) return <main className="min-h-screen bg-zinc-950 p-6 text-zinc-400">…</main>;
  const reviewed = REVIEWED_WORKER_LANGS.includes(workerLang(v.language));
  const lang = workerLang(v.language);
  return (
    <main className="mx-auto min-h-screen max-w-xl bg-zinc-950 p-4 text-zinc-100" lang={lang} data-testid="wl-page">
      <p className="text-xs text-zinc-500">{v.shop}</p>
      <h1 className="text-2xl font-semibold">{t('title')} · {v.name}</h1>
      <p className="text-sm text-zinc-400">{v.from} – {v.to}</p>
      {!reviewed && <p className="mt-1 inline-block rounded border border-amber-500/40 px-2 py-0.5 text-xs text-amber-200" data-testid="wl-badge">{t('badge')}</p>}
      <table className="mt-4 w-full text-base" data-testid="wl-entries">
        <tbody>
          {v.entries.map((e) => (
            <tr key={e.id} className="border-t border-zinc-800"><td className="py-2 pr-2 text-sm text-zinc-400">{e.date}</td><td className="py-2 pr-2">{e.task}</td><td className="py-2 text-right font-mono">{e.quantity} × {wageMoney(e.rate)}</td></tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-base">
        <dt>{t('work')}</dt><dd className="text-right font-mono">{wageMoney(v.totals.work)}</dd>
        <dt>{t('advance')}</dt><dd className="text-right font-mono">{wageMoney(v.totals.advances)}</dd>
        <dt>{t('paid')}</dt><dd className="text-right font-mono">{wageMoney(v.totals.paid)}</dd>
        <dt className="font-semibold">{t('due')}</dt><dd className="text-right font-mono text-xl font-semibold" data-testid="wl-due">{wageMoney(v.totals.owed)}</dd>
      </dl>
      {done ? (
        <p className="mt-6 rounded border border-zinc-700 p-3 text-lg" data-testid="wl-done" data-status={done}>{done === 'confirmed' ? t('correct') : t('wrong')} · {t('thanks')}</p>
      ) : (
        <div className="mt-6 space-y-3">
          <button type="button" data-voice="wl-correct" className="w-full rounded-lg bg-emerald-600 py-4 text-xl font-semibold text-white" onClick={() => void answer('confirmed')}>{t('correct')}</button>
          <label className="block text-sm text-zinc-400" htmlFor="wl-note">{t('note')}</label>
          <textarea id="wl-note" data-voice="wl-note" className="w-full rounded border border-zinc-700 bg-zinc-900 p-2 text-base" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" data-voice="wl-wrong" className="w-full rounded-lg border border-red-500/60 py-4 text-xl font-semibold text-red-200" onClick={() => void answer('disputed')}>{t('wrong')}</button>
        </div>
      )}
    </main>
  );
};
