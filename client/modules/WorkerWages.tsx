// client/modules/WorkerWages.tsx — Worker Wages (Feature 4; was "Karigar Hisaab"). Owner's page: this week's work,
// wages by code, confirmation status per worker, and the week sheet. Every button that changes money only PROPOSES;
// the owner's yes in the existing gate saves. The worker link opens WhatsApp only after the owner's yes.
import React, { useCallback, useEffect, useState } from 'react';
import { tx, getUiLang, wageMoney, WORKER_LANG_NAMES, type WorkerLang } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip, SideSheet, Facts } from '../ui/Page';

interface Row { id: number; name: string; phone: string | null; language: string; pieces: number; work: number; advances: number; paid: number; owed: number; usual: string | null; confirmation: { status: string; note: string | null } | null }
interface Sheet {
  worker: { id: number; name: string; phone: string | null; language: string }; from: string; to: string;
  entries: Array<{ id: number; date: string; task: string; quantity: number; rate: number; amount: number; note: string | null }>;
  advances: Array<{ id: number; date: string; amount: number }>; payments: Array<{ id: number; date: string; amount: number }>;
  totals: { work: number; pieces: number; advances: number; paid: number; owed: number }; confirmation: { status: string; note: string | null } | null;
}
const appLang = () => (getUiLang() === 'en' ? 'en' : 'hi');
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const statusChip = (c: Row['confirmation']) => {
  if (!c) return <Chip>{tx('Nahi bheja')}</Chip>;
  if (c.status === 'confirmed') return <Chip tone="ok">{tx('Karigar ne sahi kaha')}</Chip>;
  if (c.status === 'disputed') return <Chip tone="bad">{tx('Karigar ne galat kaha')}</Chip>;
  return <Chip tone="wait">{tx('Jawab baaki')}</Chip>;
};

export const WorkerWages: React.FC<{
  presentProposal: (p: unknown) => Promise<void>;
  offerWhatsApp: (o: { name: string; message: string; wa_url: string; app_url: string; phone: string | null }) => void;
  speak: (line: string) => Promise<void>;
}> = ({ presentProposal, offerWhatsApp, speak }) => {
  const [from, setFrom] = useState<string | null>(null);
  const [data, setData] = useState<{ from: string; to: string; items: Row[]; metrics: { owed: number; paid: number; advances: number; pending: number } } | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', language: 'hi' });

  const load = useCallback(async () => {
    try { const j = await (await fetch(`/api/workers${from ? `?from=${from}` : ''}`)).json(); setData(j); } catch { setMsg(tx('Abhi load nahi hua.')); }
  }, [from]);
  const openSheet = useCallback(async (id: number) => {
    const j = await (await fetch(`/api/workers/${id}/week${from ? `?from=${from}` : ''}`)).json();
    if (j.worker) setSheet(j);
  }, [from]);
  useEffect(() => { void load(); }, [load]);
  useDataChanged(() => { void load(); if (sheet) void openSheet(sheet.worker.id); });
  useEffect(() => {
    const on = (e: Event) => { const id = Number((e as CustomEvent).detail?.worker_id); if (id) void openSheet(id); };
    window.addEventListener('zubaan:worker-open', on);
    return () => window.removeEventListener('zubaan:worker-open', on);
  }, [openSheet]);

  const post = async (path: string, body: Record<string, unknown>) => {
    setMsg('');
    const r = await fetch(`/api/workers/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_lang: appLang(), ...body }) });
    const j = await r.json();
    if (!r.ok) { setMsg(j.message || ''); if (j.message) void speak(j.message); return null; }
    return j;
  };
  const propose = async (path: string, body: Record<string, unknown>) => { const j = await post(`propose/${path}`, body); if (j?.proposal) await presentProposal(j.proposal); };
  const sendLink = async (w: { id: number }) => {
    const j = await post('link', { worker_id: w.id, from: data?.from });
    if (!j) return;
    offerWhatsApp({ name: j.worker_name, message: j.message, wa_url: j.wa_url, app_url: j.url, phone: j.phone });
    void speak(appLang() === 'en' ? `Shall I open WhatsApp with ${j.worker_name}'s week?` : `${j.worker_name} ka hafta WhatsApp mein kholoon?`);
  };

  const m = data?.metrics;
  return (
    <div className="zb-page" data-testid="ww-page">
      <PageHead
        title={tx('Karigar Mazdoori')}
        sub={tx('Karigar ka kaam boliye; mazdoori code nikaalta hai; karigar link se pakka karta hai.')}
        actions={<>
          <button type="button" data-voice="ww-week-prev" className="zb-btn" onClick={() => setFrom(shift(data?.from || new Date().toISOString().slice(0, 10), -7))}>{tx('Pichhla hafta')}</button>
          <span className="text-xs text-zinc-400" data-testid="ww-week">{data ? `${data.from} – ${data.to}` : ''}</span>
          <button type="button" data-voice="ww-week-next" className="zb-btn" onClick={() => setFrom(shift(data?.from || new Date().toISOString().slice(0, 10), 7))}>{tx('Agla hafta')}</button>
        </>}
      />
      <Metrics testid="ww-metrics" items={[
        { label: tx('Is hafte dena hai'), value: wageMoney(m?.owed || 0), tone: m?.owed ? 'wait' : undefined, testid: 'ww-metric-owed' },
        { label: tx('Is hafte diya'), value: wageMoney(m?.paid || 0), testid: 'ww-metric-paid' },
        { label: tx('Baaki advance'), value: wageMoney(m?.advances || 0), testid: 'ww-metric-advances' },
        { label: tx('Jawab baaki'), value: m?.pending || 0, tone: m?.pending ? 'wait' : undefined, testid: 'ww-metric-pending' },
      ]} />
      {msg && <div className="mt-2 text-sm text-amber-200" role="status" data-testid="ww-error">{msg}</div>}

      {!data?.items.length ? (
        <Empty testid="ww-empty">{tx('Abhi koi karigar nahi. "karigar Ramesh jodo, phone 98765 43210" boliye.')}</Empty>
      ) : (
        <div className="mt-3 overflow-x-auto rounded border border-zinc-800">
          <table className="w-full min-w-[560px] text-sm" data-testid="ww-table">
            <thead className="bg-zinc-900 text-left text-xs text-zinc-400">
              <tr><th className="px-2 py-1">{tx('Karigar')}</th><th className="px-2 py-1">{tx('Bhasha')}</th><th className="px-2 py-1 text-right">{tx('Piece')}</th><th className="px-2 py-1 text-right">{tx('Dena hai')}</th><th className="px-2 py-1">{tx('Pakka')}</th></tr>
            </thead>
            <tbody>
              {data.items.map((w) => (
                <tr key={w.id} className="border-t border-zinc-800" data-testid="ww-row">
                  <td className="px-2 py-1">
                    <button type="button" data-voice="ww-open" className="text-left underline-offset-2 hover:underline" onClick={() => void openSheet(w.id)}>{w.name}</button>
                    {w.usual && <span className="ml-2 text-xs text-zinc-500">{w.usual}</span>}
                  </td>
                  <td className="px-2 py-1 text-zinc-400">{WORKER_LANG_NAMES[w.language as WorkerLang] || w.language}</td>
                  <td className="px-2 py-1 text-right font-mono">{w.pieces}</td>
                  <td className="px-2 py-1 text-right font-mono">{wageMoney(w.owed)}</td>
                  <td className="px-2 py-1">{statusChip(w.confirmation)}{w.confirmation?.note && <span className="ml-1 text-xs text-red-200">“{w.confirmation.note}”</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="mt-3 text-sm" data-testid="ww-add">
        <summary className="cursor-pointer text-zinc-400" data-voice="ww-add-toggle">{tx('Naya karigar')}</summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="ww-add-name">{tx('Naam')}</label>
          <input id="ww-add-name" data-voice="ww-add-name" className="zb-btn w-40" placeholder={tx('Naam')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <label className="sr-only" htmlFor="ww-add-phone">{tx('Phone')}</label>
          <input id="ww-add-phone" data-voice="ww-add-phone" className="zb-btn w-40" inputMode="tel" placeholder={tx('Phone')} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <label className="sr-only" htmlFor="ww-add-lang">{tx('Bhasha')}</label>
          <select id="ww-add-lang" data-voice="ww-add-lang" className="zb-btn" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
            {Object.entries(WORKER_LANG_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="button" data-voice="ww-add" className="zb-btn zb-btn-primary" onClick={() => void propose('add', form)}>{tx('Karigar jodo')}</button>
        </div>
      </details>

      <SideSheet open={!!sheet} title={sheet ? `${sheet.worker.name} · ${sheet.from} – ${sheet.to}` : ''} onClose={() => setSheet(null)} testid="ww-sheet">
        {sheet && (
          <div className="space-y-3 text-sm">
            <Facts rows={[
              [tx('Kaam'), `${wageMoney(sheet.totals.work)} · ${sheet.totals.pieces} ${tx('piece')}`],
              [tx('Advance'), wageMoney(sheet.totals.advances)],
              [tx('Diya'), wageMoney(sheet.totals.paid)],
              [tx('Dena hai'), <span key="o" className="font-mono" data-testid="ww-sheet-owed">{wageMoney(sheet.totals.owed)}</span>],
              [tx('Pakka'), statusChip(sheet.confirmation)],
            ]} />
            {sheet.confirmation?.note && <p className="text-red-200">“{sheet.confirmation.note}”</p>}
            <table className="w-full text-xs" data-testid="ww-entries">
              <tbody>
                {sheet.entries.map((e) => (
                  <tr key={e.id} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{e.date}</td><td className="py-1 pr-2">{e.task}{e.note && <span className="ml-1 text-zinc-500">({tx('sudhaar')})</span>}</td>
                    <td className="py-1 pr-2 text-right font-mono">{e.quantity} × {wageMoney(e.rate)}</td><td className="py-1 text-right font-mono">{wageMoney(e.amount)}</td>
                  </tr>
                ))}
                {sheet.advances.map((a) => <tr key={`a${a.id}`} className="border-t border-zinc-800"><td className="py-1 pr-2">{a.date}</td><td className="py-1 pr-2" colSpan={2}>{tx('Advance')}</td><td className="py-1 text-right font-mono">-{wageMoney(a.amount)}</td></tr>)}
                {sheet.payments.map((p) => <tr key={`p${p.id}`} className="border-t border-zinc-800"><td className="py-1 pr-2">{p.date}</td><td className="py-1 pr-2" colSpan={2}>{tx('Diya')}</td><td className="py-1 text-right font-mono">-{wageMoney(p.amount)}</td></tr>)}
              </tbody>
            </table>
            <div className="flex flex-wrap gap-2">
              <button type="button" data-voice="ww-link" className="zb-btn" onClick={() => void sendLink(sheet.worker)}>{tx('Karigar ko hafta bhejo')}</button>
              <button type="button" data-voice="ww-settle" className="zb-btn zb-btn-primary" onClick={() => void propose('settle', { worker: sheet.worker.name, from: sheet.from })}>{tx('Hafta chukta karo')}</button>
            </div>
          </div>
        )}
      </SideSheet>
    </div>
  );
};
