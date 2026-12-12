// client/modules/BillCheck.tsx — Bill Check (Feature 3; was "Bill Jaanch"). The owner shows a supplier bill to the
// camera (auto-capture once the picture is steady) or uploads a photo/PDF. The server reads it; every check and ₹
// difference is computed by code. Save and "at risk" only PROPOSE; the owner's yes in the existing gate saves.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tx, getUiLang, BILL_MAX_BYTES, BILL_MIMES, billMoney } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip } from '../ui/Page';

type BF<T> = { value: T | null; status: 'clear' | 'check' };
interface Line { description: string; quantity: number | null; unit: string | null; rate: number | null; amount: number | null; status: 'clear' | 'check' }
interface Finding { kind: string; severity: 'red' | 'amber'; line: number | null; impact: number; text: string; vars: Record<string, string | number> }
export interface BillCheckView {
  id: string; file_name: string; mime: string; model: string | null; cached: boolean; sha_short: string; has_image: boolean;
  extract: { supplier: BF<string>; bill_number: BF<string>; date: BF<string>; lines: Line[]; tax: BF<number>; discount: BF<number>; total: BF<number>; due_date: BF<string>; delivery_date: BF<string>; payment_terms: BF<string>; terms: Array<{ kind: string; text: string; explanation: string }> };
  findings: Finding[]; summary: { count: number; extra: number; line: string }; spoken: string; terms_label: string;
}
interface Saved { id: number; supplier: string; bill_number: string | null; bill_date: string | null; total: number | null; has_image: boolean; findings: number; extra: number }
type Stage = 'idle' | 'camera' | 'preview' | 'checking' | 'result' | 'failed';

const appLang = () => (getUiLang() === 'en' ? 'en' : 'hi');
const money = (n: number | null | undefined) => (n == null ? '—' : billMoney(n));
const b64 = (blob: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });

export const BillCheck: React.FC<{
  language: string; speak: (line: string) => Promise<void>; presentProposal: (p: unknown) => Promise<void>;
  offerWhatsApp: (o: { name: string; message: string; wa_url: string }) => void;
}> = ({ speak, presentProposal, offerWhatsApp }) => {
  const [stage, setStage] = useState<Stage>('idle');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string; mime: string; name: string } | null>(null);
  const [check, setCheck] = useState<BillCheckView | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [msg, setMsg] = useState('');
  const [progress, setProgress] = useState('');
  const [zoom, setZoom] = useState(false);
  const [fix, setFix] = useState<{ line: number | null; field: string; value: string } | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pid = useRef('');

  const load = useCallback(async () => {
    try { const j = await (await fetch('/api/bills')).json(); setSaved(j.items || []); } catch { /* list only */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useDataChanged(() => { void load(); });

  const stopCamera = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => stopCamera, []);

  const takeFrame = useCallback(() => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((blob) => { if (!blob) return; stopCamera(); setPhoto({ blob, url: URL.createObjectURL(blob), mime: 'image/jpeg', name: 'camera.jpg' }); setStage('preview'); }, 'image/jpeg', 0.9);
  }, []);

  const openCamera = useCallback(async () => {
    setMsg(''); setCheck(null); setPhoto(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
      setStage('camera');
      requestAnimationFrame(() => { if (video.current) { video.current.srcObject = stream.current; void video.current.play().catch(() => undefined); } });
    } catch {
      setStage('idle');
      setMsg(tx('Camera nahi khula. "Bill upload karo" se photo daaliye.'));
    }
  }, []);

  // auto-capture: once the picture has been steady for about 1.2 s (small grey frames compared by code)
  useEffect(() => {
    if (stage !== 'camera') return;
    const c = document.createElement('canvas'); c.width = 32; c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    let prev: Uint8ClampedArray | null = null; let steady = 0;
    const t = window.setInterval(() => {
      const v = video.current;
      if (!v || !v.videoWidth) return;
      g.drawImage(v, 0, 0, 32, 24);
      const d = g.getImageData(0, 0, 32, 24).data;
      if (prev) {
        let diff = 0; let light = 0;
        for (let i = 0; i < d.length; i += 4) { diff += Math.abs(d[i] - prev[i]); light += d[i]; }
        const avg = diff / (d.length / 4); const bright = light / (d.length / 4);
        steady = avg < 4 && bright > 60 ? steady + 1 : 0;
        if (steady >= 4) { window.clearInterval(t); takeFrame(); }
      }
      prev = new Uint8ClampedArray(d);
    }, 300);
    return () => window.clearInterval(t);
  }, [stage, takeFrame]);

  useEffect(() => {
    const on = () => { void openCamera(); };
    window.addEventListener('zubaan:bill-camera', on);
    return () => window.removeEventListener('zubaan:bill-camera', on);
  }, [openCamera]);

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    setMsg(''); setCheck(null);
    const mime = f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
    if (!(BILL_MIMES as readonly string[]).includes(mime)) { setMsg(tx('Photo (JPG, PNG, WEBP) ya PDF daaliye.')); return; }
    if (f.size > BILL_MAX_BYTES) { setMsg(tx('File bahut badi hai (8 MB tak).')); return; }
    stopCamera();
    setPhoto({ blob: f, url: URL.createObjectURL(f), mime, name: f.name }); setStage('preview');
  };

  const runCheck = useCallback(async () => {
    if (!photo) return;
    setStage('checking'); setMsg(''); setProgress(tx('Padh rahi hoon…'));
    pid.current = `bill-${Date.now().toString(36)}`;
    const poll = window.setInterval(async () => {
      try {
        const p = await (await fetch(`/api/bills/progress/${pid.current}`)).json();
        if (p.state === 'busy') setProgress(tx('Gemini vyast hai, dobara try kar rahi hoon…'));
        else if (p.state === 'next') setProgress(tx('Doosra model try kar rahi hoon…'));
        else if (p.state === 'processing') setProgress(`${tx('Padh rahi hoon…')} ${p.seconds ?? 0}s`);
      } catch { /* progress only */ }
    }, 1000);
    try {
      const r = await fetch('/api/bills/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image_b64: await b64(photo.blob), mime: photo.mime, file_name: photo.name, progress_id: pid.current, app_lang: appLang() }) });
      const j = await r.json();
      if (!r.ok) { setStage(r.status === 499 ? 'preview' : 'failed'); setMsg(j.message || tx('Abhi bill nahi padh pa rahi.')); return; }
      setCheck(j.check); setStage('result');
      void speak(j.check.spoken);
    } catch {
      setStage('failed'); setMsg(tx('Abhi bill nahi padh pa rahi.'));
    } finally { window.clearInterval(poll); setProgress(''); }
  }, [photo, speak]);

  const cancel = async () => { try { await fetch(`/api/bills/progress/${pid.current}/cancel`, { method: 'POST' }); } catch { /* ignore */ } };

  const post = async (path: string, body: Record<string, unknown> = {}) => {
    const r = await fetch(`/api/bills/check/${check!.id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_lang: appLang(), ...body }) });
    const j = await r.json();
    if (!r.ok) { setMsg(j.message || ''); return null; }
    return j;
  };
  const confirmNumber = async () => {
    if (!fix) return;
    const j = await post('confirm', { field: fix.field, line: fix.line, value: fix.value === '' ? null : fix.value });
    if (j) { setCheck(j.check); setFix(null); }
  };
  const save = async () => { const j = await post('save'); if (j) await presentProposal(j.proposal); };
  const risk = async (customer: string) => { const j = await post('risk', { customer }); if (j) await presentProposal(j.proposal); };
  const message = async () => {
    const j = await post('message');
    if (!j) return;
    if (!j.has_findings) { setMsg(tx('Is bill mein bhejne layak koi farq nahi hai.')); return; }
    offerWhatsApp({ name: check!.extract.supplier.value || tx('Supplier'), message: j.text, wa_url: j.wa_url });
    void speak(appLang() === 'en' ? 'Shall I open WhatsApp with this message?' : 'Yeh message WhatsApp mein kholoon?');
  };

  const flagged = (i: number | null, field?: string) => {
    if (!check) return '';
    const f = check.findings.filter((x) => x.line === i && (field ? (field === 'amount' ? ['line_math', 'check_field'].includes(x.kind) : field === 'rate' ? x.kind === 'price_rise' : field === 'quantity' ? x.kind === 'quantity' : false) : true));
    if (f.some((x) => x.severity === 'red')) return 'bg-red-500/15 text-red-200';
    if (f.length) return 'bg-amber-500/15 text-amber-200';
    return '';
  };
  const x = check?.extract;
  const lateOrders = check?.findings.filter((f) => f.kind === 'late_delivery') || [];
  const totalSaved = saved.reduce((s, b) => s + Number(b.total || 0), 0);
  const extraFound = saved.reduce((s, b) => s + Number(b.extra || 0), 0);

  return (
    <div className="zb-page" data-testid="bc-page">
      <PageHead
        title={tx('Bill Jaanch')}
        sub={tx('Supplier ka bill camera ko dikhaiye; hisaab code check karta hai.')}
        actions={<>
          <button type="button" data-voice="bc-camera" className="zb-btn zb-btn-primary" onClick={() => void openCamera()}>{tx('Camera kholo')}</button>
          <button type="button" data-voice="bc-upload" className="zb-btn" onClick={() => input.current?.click()}>{tx('Bill upload karo')}</button>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" data-testid="bc-input" data-voice="bc-file"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; pickFile(f); }} />
        </>}
      />
      <Metrics testid="bc-metrics" items={[
        { label: tx('Save hue bill'), value: saved.length, testid: 'bc-metric-bills' },
        { label: tx('Check karne wale'), value: saved.filter((b) => b.findings > 0).length, tone: saved.some((b) => b.findings) ? 'wait' : undefined, testid: 'bc-metric-flagged' },
        { label: tx('Bill ka kul'), value: money(totalSaved), testid: 'bc-metric-total' },
        { label: tx('Zyada maanga gaya'), value: money(extraFound), tone: extraFound ? 'wait' : undefined, testid: 'bc-metric-extra' },
      ]} />
      {msg && <div className="mt-2 text-sm text-amber-200" data-testid="bc-error" role="status">{msg}</div>}

      {stage === 'camera' && (
        <div className="mt-3 rounded-lg border border-zinc-800 p-2" data-testid="bc-camera-view">
          <video ref={video} className="max-h-[50vh] w-full rounded bg-black object-contain" playsInline muted aria-label={tx('Camera')} />
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
            <button type="button" data-voice="bc-capture" className="zb-btn zb-btn-primary" onClick={takeFrame}>{tx('Photo lo')}</button>
            <span>{tx('Bill ko seedha pakadiye; tasveer ruki to apne aap photo le loongi.')}</span>
          </div>
        </div>
      )}

      {(stage === 'preview' || stage === 'checking' || stage === 'failed') && photo && (
        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" data-testid="bc-preview">
          {photo.mime === 'application/pdf'
            ? <div className="rounded border border-zinc-800 p-4 text-sm text-zinc-300">{photo.name}</div>
            : <img src={photo.url} alt={tx('Bill ki photo')} className="max-h-[45vh] w-full rounded border border-zinc-800 object-contain" />}
          <div className="flex flex-col gap-2">
            {stage === 'checking' ? (
              <>
                <div className="text-sm text-sky-200" data-testid="bc-progress" role="status">{progress}</div>
                <button type="button" data-voice="bc-cancel" className="zb-btn" onClick={() => void cancel()}>{tx('Roko')}</button>
              </>
            ) : (
              <>
                <button type="button" data-voice="bc-use" className="zb-btn zb-btn-primary" onClick={() => void runCheck()}>{tx('Yeh photo jaancho')}</button>
                <button type="button" data-voice="bc-retake" className="zb-btn" onClick={() => void openCamera()}>{tx('Phir se lo')}</button>
                {stage === 'failed' && <button type="button" data-voice="bc-retry" className="zb-btn" onClick={() => void runCheck()}>{tx('Phir se karo')}</button>}
              </>
            )}
          </div>
        </div>
      )}

      {stage === 'result' && check && x && (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-testid="bc-card">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-base font-medium" data-testid="bc-supplier">{x.supplier.value || tx('Supplier')}</div>
              {x.bill_number.value && <Chip>{x.bill_number.value}</Chip>}
              {x.date.value && <span className="text-xs text-zinc-500">{x.date.value}</span>}
              {check.cached && <Chip tone="ok">{tx('Pehle ka nateeja')}</Chip>}
            </div>
            <div className={`mt-2 text-sm ${check.summary.count ? 'text-amber-200' : 'text-emerald-300'}`} data-testid="bc-summary">{check.summary.line}</div>
            <div className="mt-2 max-h-[40vh] overflow-auto rounded border border-zinc-800">
              <table className="w-full text-sm" data-testid="bc-table">
                <thead className="sticky top-0 bg-zinc-900 text-left text-xs text-zinc-400">
                  <tr><th className="px-2 py-1">{tx('Cheez')}</th><th className="px-2 py-1 text-right">{tx('Ginti')}</th><th className="px-2 py-1 text-right">{tx('Rate')}</th><th className="px-2 py-1 text-right">{tx('Rakam')}</th></tr>
                </thead>
                <tbody className="font-mono">
                  {x.lines.map((l, i) => (
                    <tr key={i} className="border-t border-zinc-800" data-testid="bc-line" data-flag={flagged(i) ? 'yes' : 'no'}>
                      <td className="px-2 py-1 font-sans">{l.description}{l.status === 'check' && <span className="ml-1 text-xs text-amber-300">({tx('check kijiye')})</span>}</td>
                      <td className={`px-2 py-1 text-right ${flagged(i, 'quantity')}`}>{l.quantity ?? '—'} {l.unit || ''}</td>
                      <td className={`px-2 py-1 text-right ${flagged(i, 'rate')}`}>{money(l.rate)}</td>
                      <td className={`px-2 py-1 text-right ${flagged(i, 'amount')}`}>{money(l.amount)}</td>
                    </tr>
                  ))}
                  {x.tax.value != null && <tr className="border-t border-zinc-800"><td className="px-2 py-1 font-sans" colSpan={3}>{tx('Tax')}</td><td className="px-2 py-1 text-right">{money(x.tax.value)}</td></tr>}
                  {x.discount.value != null && x.discount.value !== 0 && <tr className="border-t border-zinc-800"><td className="px-2 py-1 font-sans" colSpan={3}>{tx('Chhoot')}</td><td className="px-2 py-1 text-right">-{money(x.discount.value)}</td></tr>}
                  <tr className="border-t border-zinc-700 font-semibold"><td className="px-2 py-1 font-sans" colSpan={3}>{tx('Total')}</td><td className={`px-2 py-1 text-right ${check.findings.some((f) => f.kind === 'total_math') ? 'bg-red-500/15 text-red-200' : ''}`} data-testid="bc-total">{money(x.total.value)}</td></tr>
                </tbody>
              </table>
            </div>
            {(x.due_date.value || x.delivery_date.value || x.payment_terms.value) && (
              <div className="mt-2 text-xs text-zinc-400">
                {x.delivery_date.value && <span className="mr-3">{tx('Delivery')}: {x.delivery_date.value}</span>}
                {x.due_date.value && <span className="mr-3">{tx('Paisa dene ki tareekh')}: {x.due_date.value}</span>}
                {x.payment_terms.value && <span>{x.payment_terms.value}</span>}
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-2">
            {check.has_image && (
              <button type="button" data-voice="bc-zoom" className="block w-full" onClick={() => setZoom(true)} aria-label={tx('Bill bada karo')}>
                {check.mime === 'application/pdf'
                  ? <span className="block rounded border border-zinc-800 p-2 text-left text-xs text-zinc-400">{check.file_name}</span>
                  : <img src={`/api/bills/check/${check.id}/image`} alt={tx('Bill ki photo')} className="max-h-40 w-full rounded border border-zinc-800 object-contain" />}
              </button>
            )}
            <ul className="space-y-1" data-testid="bc-findings">
              {check.findings.map((f, i) => (
                <li key={i} className={`rounded border px-2 py-1 text-sm ${f.severity === 'red' ? 'border-red-500/40' : 'border-amber-500/40'}`} data-testid="bc-finding" data-kind={f.kind}>
                  {f.text}
                  {f.kind === 'check_field' && (
                    <button type="button" data-voice="bc-confirm" className="zb-btn ml-2 !py-0 text-xs" onClick={() => setFix({ line: f.line, field: f.line == null ? 'total' : 'amount', value: '' })}>{tx('Number sahi hai')}</button>
                  )}
                  {f.kind === 'late_delivery' && (
                    <button type="button" data-voice="bc-risk" className="zb-btn ml-2 !py-0 text-xs" onClick={() => void risk(String(f.vars.customer))}>{tx('Order risk mein daalo')}</button>
                  )}
                </li>
              ))}
            </ul>
            {fix && (
              <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="bc-fix">
                <label className="sr-only" htmlFor="bc-value">{tx('Sahi number')}</label>
                <input id="bc-value" data-voice="bc-value" inputMode="decimal" className="zb-btn w-32" placeholder={tx('Sahi number')} value={fix.value} onChange={(e) => setFix({ ...fix, value: e.target.value })} />
                <button type="button" data-voice="bc-confirm" className="zb-btn zb-btn-primary" onClick={() => void confirmNumber()}>{tx('Number sahi hai')}</button>
              </div>
            )}
            {x.terms.length > 0 && (
              <div className="rounded border border-zinc-800 p-2 text-xs" data-testid="bc-terms">
                <div className="mb-1 text-zinc-500">{check.terms_label}</div>
                {x.terms.map((t, i) => <p key={i} className="mb-1"><span className="text-zinc-300">{t.text}</span> — {t.explanation}</p>)}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" data-voice="bc-save" className="zb-btn zb-btn-primary" onClick={() => void save()}>{tx('Bill save karo')}</button>
              <button type="button" data-voice="bc-message" className="zb-btn" onClick={() => void message()}>{tx('Supplier ko message karo')}</button>
            </div>
            <div className="text-xs text-zinc-500">{tx('Sab hisaab code ne kiya.')} {check.model ? `· ${check.model}` : ''}</div>
          </div>
        </div>
      )}

      {zoom && check && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(false)} role="dialog" aria-label={tx('Bill ki photo')}>
          <img src={`/api/bills/check/${check.id}/image`} alt={tx('Bill ki photo')} className="max-h-full max-w-full object-contain" />
        </div>
      )}

      {stage === 'idle' && !saved.length && (
        <Empty testid="bc-empty">{tx('Abhi koi bill nahi. "bill jaanch karo" boliye ya photo daaliye.')}</Empty>
      )}
      {saved.length > 0 && stage !== 'camera' && (
        <div className="mt-4">
          <div className="mb-1 text-xs uppercase tracking-wide text-zinc-500">{tx('Save hue bill')}</div>
          <ul className="divide-y divide-zinc-800 rounded border border-zinc-800 text-sm" data-testid="bc-saved">
            {saved.slice(0, 12).map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 px-2 py-1" data-testid="bc-saved-row">
                <span className="min-w-0 truncate">{b.supplier} {b.bill_number ? `· ${b.bill_number}` : ''} {b.bill_date ? `· ${b.bill_date}` : ''}</span>
                <span className="font-mono">{money(b.total)}{b.findings ? <span className="ml-2 text-amber-300">{b.findings} {tx('check')}</span> : null}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
