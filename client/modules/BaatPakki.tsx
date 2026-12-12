// client/modules/BaatPakki.tsx — Baat Pakki: "sauda suno" listens to a haggle (max 3 min), then the final terms
// are worked out by CODE (shared/deal.ts) from raw spans (Gemini when set up, else the browser transcript).
// Audio stays in this tab's memory until the one extract request; nothing saves it. Questions come one at a
// time; the read-back is a template; "haan" on the EXISTING order proposal creates the order.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectDealCommand, applyAnswer, nextQuestion, parseDealCorrection, questionText, dealText, DEAL_MAX_SECONDS, tx,
  type Deal, type DealQuestion, type KnownCustomer, type TraceStep,
} from '@zubaan/shared';
import { PageHead, Metrics, Empty, rupees } from '../ui/Page';

export interface DealReply { say: string; proposal?: any; silent?: boolean }
type Stage = 'idle' | 'listening' | 'working' | 'asking' | 'card';
export const dealController: { handle: ((text: string, hasPending: boolean) => Promise<DealReply | null>) | null; stage: () => Stage } = { handle: null, stage: () => 'idle' };
export const DEAL_TRACE_EVENT = 'zubaan:deal-trace';

const post = async (url: string, body: unknown) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, j: (await r.json().catch(() => ({}))) as any };
};
const blobToBase64 = (b: Blob) => new Promise<string>((resolve) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
  fr.onerror = () => resolve('');
  fr.readAsDataURL(b);
});

export const BaatPakki: React.FC<{ language: string }> = ({ language }) => {
  const [stage, setStageState] = useState<Stage>('idle');
  const [lines, setLines] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [deal, setDealState] = useState<Deal | null>(null);
  const [question, setQuestionState] = useState<DealQuestion | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastLine, setLastLine] = useState('');
  const [recording, setRecording] = useState(false);
  const stageRef = useRef<Stage>('idle');
  const linesRef = useRef<string[]>([]);
  const dealRef = useRef<Deal | null>(null);
  const qRef = useRef<DealQuestion | null>(null);
  const customersRef = useRef<KnownCustomer[]>([]);
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedRef = useRef(0);
  const proposalRef = useRef<number | null>(null);
  const langRef = useRef(language);
  langRef.current = language;
  const setStage = (s: Stage) => { stageRef.current = s; setStageState(s); };
  const setDeal = (d: Deal | null) => { dealRef.current = d; setDealState(d); };
  const setQuestion = (q: DealQuestion | null) => { qRef.current = q; setQuestionState(q); };
  const T = (k: Parameters<typeof dealText>[1], v: Record<string, string | number> = {}) => dealText(langRef.current, k, v);

  const releaseMic = () => {
    try { if (recRef.current && recRef.current.state !== 'inactive') recRef.current.stop(); } catch { /* already stopped */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    recRef.current = null; streamRef.current = null;
    setRecording(false);
  };
  const discard = () => { releaseMic(); chunksRef.current = []; linesRef.current = []; setLines([]); };

  const publishTrace = (d: Deal) => {
    window.dispatchEvent(new CustomEvent(DEAL_TRACE_EVENT, { detail: { steps: d.trace, source: d.source, spans: d.spans } }));
  };

  const startListening = async (): Promise<DealReply> => {
    discard();
    setDeal(null); setQuestion(null); setNotice(null); proposalRef.current = null;
    startedRef.current = Date.now(); setElapsed(0);
    setStage('listening');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) => (window as any).MediaRecorder?.isTypeSupported?.(m)) || '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
      rec.start(1000);
      recRef.current = rec; streamRef.current = stream;
      setRecording(true);
    } catch {
      setRecording(false); // no recorder: the browser transcript alone is used
    }
    return { say: `${T('started')} ${T('notice')}` };
  };

  const stopRecorder = () => new Promise<Blob | null>((resolve) => {
    const rec = recRef.current;
    if (!rec || rec.state === 'inactive') { releaseMic(); resolve(chunksRef.current.length ? new Blob(chunksRef.current, { type: chunksRef.current[0].type }) : null); return; }
    rec.onstop = () => {
      const type = rec.mimeType || chunksRef.current[0]?.type || 'audio/webm';
      const blob = chunksRef.current.length ? new Blob(chunksRef.current, { type }) : null;
      releaseMic();
      resolve(blob);
    };
    try { rec.stop(); } catch { releaseMic(); resolve(null); }
  });

  const propose = async (d: Deal): Promise<DealReply> => {
    const { ok, j } = await post('/api/deal/propose', { deal: d, lang: langRef.current });
    if (!ok) return { say: `${j.message || j.error} ${j.next_step || ''}`.trim() };
    proposalRef.current = j.proposal.id;
    setStage('card');
    publishTrace(d);
    return { say: '', proposal: j.proposal };
  };

  const ask = (d: Deal, prefix = ''): Promise<DealReply> | DealReply => {
    const q = nextQuestion(d);
    setDeal(d);
    setQuestion(q);
    if (!q) return propose(d);
    setStage('asking');
    return { say: `${prefix} ${questionText(langRef.current, q)}`.trim() };
  };

  const finish = async (timeUp = false): Promise<DealReply> => {
    if (stageRef.current !== 'listening') return { say: '' };
    setStage('working');
    const blob = await stopRecorder();
    const audio_b64 = blob ? await blobToBase64(blob) : '';
    const mime = blob?.type || '';
    chunksRef.current = [];
    const { ok, j } = await post('/api/deal/extract', { audio_b64, mime, transcript: linesRef.current, lang: langRef.current });
    if (!ok) { setStage('idle'); return { say: `${j.message || j.error} ${j.next_step || ''}`.trim() }; }
    customersRef.current = j.customers || [];
    setNotice(j.notice ? `${j.notice.message} ${j.notice.next_step}` : null);
    const lead = [timeUp ? T('timeUp') : T('ended'), j.notice?.say || ''].filter(Boolean).join(' ');
    return ask(j.deal as Deal, lead);
  };

  const handle = useCallback(async (text: string, hasPending: boolean): Promise<DealReply | null> => {
    const said = text.trim();
    const cmd = detectDealCommand(said);
    const s = stageRef.current;
    if (cmd?.kind === 'start' && s !== 'listening') return startListening();
    if (s === 'listening') {
      if (cmd?.kind === 'end') return finish();
      if (cmd?.kind === 'cancel') { discard(); setStage('idle'); return { say: T('cancelled') }; }
      linesRef.current = [...linesRef.current, said].slice(-200);
      setLines(linesRef.current);
      return { say: '', silent: true }; // no speaking while the two of them talk
    }
    if (s === 'asking') {
      if (cmd?.kind === 'cancel') { discard(); setDeal(null); setQuestion(null); setStage('idle'); return { say: T('cancelled') }; }
      const d = dealRef.current; const q = qRef.current;
      if (!d || !q) return null;
      const next = applyAnswer(d, q.field, said, { customers: customersRef.current });
      if (!next) return { say: T('didNotFit', { question: questionText(langRef.current, q) }) };
      return ask(next);
    }
    if (s === 'card') {
      const d = dealRef.current;
      if (!d) return null;
      if (cmd?.kind === 'reread') {
        if (proposalRef.current) await post(`/api/proposals/${proposalRef.current}/reject`, { owner_id: 1 });
        return propose(d);
      }
      if (cmd?.kind === 'cancel') {
        if (proposalRef.current) await post(`/api/proposals/${proposalRef.current}/reject`, { owner_id: 1 });
        discard(); setDeal(null); setStage('idle');
        return { say: T('cancelled') };
      }
      // a correction on the card: "nahi 1700 tha", "advance 300", "naam Ravi Kumar", "date 20 december"
      const c = parseDealCorrection(said);
      if (!c) return null; // "haan" / "nahi" go to the existing proposal flow
      const next = applyAnswer(d, c.field, c.text, { customers: customersRef.current });
      if (!next) return null;
      if (hasPending && proposalRef.current) await post(`/api/proposals/${proposalRef.current}/reject`, { owner_id: 1 });
      proposalRef.current = null;
      return ask(next);
    }
    return null;
  }, []);

  useEffect(() => {
    dealController.handle = handle;
    dealController.stage = () => stageRef.current;
    return () => { dealController.handle = null; dealController.stage = () => 'idle'; };
  }, [handle]);

  // the 3-minute limit: a real clock, the listen ends itself
  useEffect(() => {
    if (stage !== 'listening') return;
    const id = setInterval(() => {
      const secs = Math.floor((Date.now() - startedRef.current) / 1000);
      setElapsed(secs);
      if (secs >= DEAL_MAX_SECONDS) void finish(true).then((r) => { setLastLine(r.say); window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail: r })); });
    }, 500);
    return () => clearInterval(id);
  }, [stage]);
  useEffect(() => () => discard(), []);

  const tap = (text: string) => {
    void handle(text, proposalRef.current != null).then((r) => {
      if (!r || r.silent) return;
      setLastLine(r.say);
      window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail: r }));
    });
  };

  const btn = 'zb-btn';
  const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  const tone = (st?: string) => (st === 'override' || st === 'ambiguous' ? 'text-amber-300' : st === 'missing' ? 'text-zinc-500' : 'text-zinc-100');
  const fields: Array<{ key: keyof Deal; label: string; value: string }> = deal ? [
    { key: 'customer', label: tx('Grahak'), value: deal.customer.value ? `${deal.customer.value.name}${deal.customer.value.id ? '' : ` (${tx('naya')})`}` : '—' },
    { key: 'item', label: tx('Cheez'), value: deal.item.value ?? '—' },
    { key: 'quantity', label: tx('Kitne'), value: deal.quantity.value != null ? String(deal.quantity.value) : '—' },
    { key: 'price', label: tx('Daam'), value: deal.price.value != null ? `₹${deal.price.value.toLocaleString('en-IN')}${deal.unit.value === 'each' ? ` ${tx('ek ka')}` : ''}` : '—' },
    { key: 'advance', label: tx('Advance'), value: deal.advance.value != null ? `₹${deal.advance.value.toLocaleString('en-IN')}` : '—' },
    { key: 'date', label: tx('Delivery'), value: deal.date.value ?? '—' },
  ] : [];

  return (
    <div className="zb-page" data-testid="deal" data-stage={stage}>
      <PageHead title={tx('Baat Pakki')} sub={tx('Grahak se baat suno; code daam, advance aur tareekh nikaalta hai, aapki haan ke baad order banta hai.')} actions={<>
        {stage !== 'listening' && <button type="button" data-voice="deal-start" className={`${btn} zb-btn-primary`} onClick={() => tap('sauda suno')}>{tx('Sauda suno')}</button>}
        {stage === 'listening' && <button type="button" data-voice="deal-end" className={btn} onClick={() => tap('sauda khatam')}>{tx('Sauda khatam')}</button>}
        {(stage === 'listening' || stage === 'asking' || stage === 'card') && <button type="button" data-voice="deal-cancel" className={btn} onClick={() => tap('ruko')}>{tx('Ruko')}</button>}
        {stage === 'card' && <button type="button" data-voice="deal-reread" className={btn} onClick={() => tap('phir se padho')}>{tx('Phir se padho')}</button>}
      </>} />
      <Metrics testid="deal-metrics" items={[
        { label: tx('Total'), value: deal?.total != null ? rupees(deal.total) : '—' },
        { label: tx('Advance'), value: deal?.advance.value != null ? rupees(deal.advance.value) : '—', tone: deal?.advance.value ? 'ok' : undefined },
        { label: tx('Baaki'), value: deal?.balance != null ? rupees(deal.balance) : '—', tone: deal?.balance ? 'wait' : undefined },
        { label: tx('Delivery'), value: deal?.date.value ?? '—' },
      ]} />
      {!deal && stage === 'idle' && <Empty testid="deal-empty">{tx('Grahak se baat shuru karne se pehle boliye: "sauda suno"')}</Empty>}

      {stage === 'listening' && (
        <div className="rounded-xl border border-red-900/70 bg-red-950/30 p-4" data-testid="deal-banner">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-red-200">● {tx('Sauda sun raha hai')}{recording ? '' : ` — ${tx('sirf shabd')}`}</span>
            <span className="tabular-nums text-sm text-red-200" data-testid="deal-timer">{mmss(elapsed)} / {mmss(DEAL_MAX_SECONDS)}</span>
          </div>
          <p className="mt-2 text-xs text-red-100/80" data-testid="deal-notice">{dealText(language, 'notice')}</p>
        </div>
      )}

      {lines.length > 0 && (stage === 'listening' || stage === 'working') && (
        <ol className="space-y-1 text-sm text-zinc-300" data-testid="deal-transcript">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
        </ol>
      )}
      {stage === 'working' && <p className="text-sm text-zinc-400">{dealText(language, 'extracting')}</p>}
      {notice && <p className="text-xs text-amber-300" data-testid="deal-source-notice">{notice}</p>}
      {question && stage === 'asking' && <p className="text-base font-semibold text-amber-200" data-testid="deal-question" data-field={question.field}>{questionText(language, question)}</p>}
      {lastLine && <p className="text-xs text-zinc-400">{lastLine}</p>}

      {deal && (
        <section className="zb-card" data-testid="deal-card" data-source={deal.source}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {fields.map((f) => {
              const st = (deal[f.key] as any)?.status as string | undefined;
              return (
                <div key={String(f.key)} data-testid={`deal-field-${String(f.key)}`} data-status={st}>
                  <div className="text-xs uppercase text-zinc-500">{f.label}</div>
                  <div className={`text-[15px] font-medium ${tone(st)}`}>{f.value}</div>
                </div>
              );
            })}
            <div data-testid="deal-total">
              <div className="text-xs uppercase text-zinc-500">{tx('Total')} / {tx('Baaki')}</div>
              <div className="text-lg font-semibold tabular-nums text-white">{deal.total != null ? `₹${deal.total.toLocaleString('en-IN')}` : '—'} / {deal.balance != null ? `₹${deal.balance.toLocaleString('en-IN')}` : '—'}</div>
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-1 text-xs uppercase text-zinc-500">{tx('Kisne kya kaha')}</div>
              <ol className="space-y-1 text-sm" data-testid="deal-spans">
                {deal.spans.map((s, i) => (
                  <li key={i} className="text-zinc-300"><span className="text-zinc-500">{i + 1}. {s.speaker === 'owner' ? tx('Dukaandaar') : s.speaker === 'customer' ? tx('Grahak') : '?'}:</span> {s.text}</li>
                ))}
              </ol>
            </div>
            <div>
              <div className="mb-1 text-xs uppercase text-zinc-500">{tx('Kaise tay hua')}</div>
              <ol className="space-y-1 text-xs" data-testid="deal-trail">
                {deal.trace.map((st: TraceStep, i) => (
                  <li key={i} data-testid="deal-step" data-rule={st.rule} data-status={st.status} className={st.status === 'ok' ? 'text-zinc-300' : st.status === 'missing' ? 'text-zinc-500' : 'text-amber-300'}>
                    {st.detail}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
