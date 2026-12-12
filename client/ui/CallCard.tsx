// client/ui/CallCard.tsx — Zubaan Phone Karega: the live call card (any screen) and its voice controller.
// Plan -> read-back -> "haan" dials (one-time token) -> live status + transcript from SSE (data.changed) ->
// answer line -> "ChainMind update karoon?" as a normal proposal (the existing "haan" path).
// Nothing here simulates a call: every status and line shown comes from the server.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { detectCallCommand, callText, tx } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';

export interface CallReply { say: string; proposal?: any }
export const callController: { handle: ((text: string, proposalPending: boolean) => Promise<CallReply | null>) | null } = { handle: null };

type Line = { who: 'ai' | 'them'; text: string };
interface CallView {
  id: number; contact_name: string; phone_masked: string; intent: 'ask' | 'tell'; topic: string; status: string; live: boolean; ended: boolean;
  transcript: Line[]; answer_text: string | null; answer_date_text: string | null; dependency_name: string | null; ripple_status: string | null; error_code: string | null;
  answered_at: string | null; ended_at: string | null; limit_seconds: number;
}
interface CallErr { error: string; message: string; next_step: string; fallback: { whatsapp: string } | null }

const STATUS_KEY: Record<string, Parameters<typeof callText>[1]> = {
  planned: 'statusLabel', dialing: 'dialing', ringing: 'ringing', in_progress: 'connected', completed: 'completed', no_answer: 'noAnswer',
  busy: 'busy', failed: 'failed', timeout: 'timeout', hung_up: 'hungUp', cancelled: 'cancelled', expired: 'expired',
};
const YES = 'haan';
function elapsed(from: string | null, to: string | null, fixed?: number): string {
  const sec = fixed ?? Math.max(0, Math.floor(((to ? Date.parse(to) : Date.now()) - Date.parse(from || '')) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
const NO = 'nahi';

export const CallCard: React.FC<{ language: string }> = ({ language }) => {
  const L = language;
  const [call, setCall] = useState<CallView | null>(null);
  const [answerLine, setAnswerLine] = useState<string | null>(null);
  const [error, setError] = useState<CallErr | null>(null);
  const [hidden, setHidden] = useState(false);
  const [, setTick] = useState(0);
  const planRef = useRef<{ id: number; token: string } | null>(null);
  const announcedRef = useRef<Set<number>>(new Set());
  const offeredRef = useRef<Set<number>>(new Set());
  const langRef = useRef(L);
  langRef.current = L;

  const say = (detail: CallReply) => window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail }));

  const offerRipple = useCallback(async (c: CallView, line: string | null): Promise<CallReply | null> => {
    const r = await fetch(`/api/calls/${c.id}/ripple`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: langRef.current }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { say: `${j.message || ''} ${j.next_step || ''}`.trim() };
    // the proposal's read-back is the template question; "haan" goes to the existing confirm path
    return { say: line || '', proposal: { ...j.proposal, readback_text: j.say } };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const j = await (await fetch(`/api/calls/latest?lang=${encodeURIComponent(langRef.current)}`)).json();
      const c: CallView | null = j.call;
      setCall(c);
      setAnswerLine(j.answer_line || null);
      if (!c) return;
      if (c.status !== 'planned' && planRef.current?.id === c.id) planRef.current = null;
      if (c.live || c.status === 'planned') setHidden(false);
      // When a call ends, say what happened once (from server data), and offer the ChainMind update.
      if (c.ended && c.status !== 'cancelled' && c.status !== 'expired' && !announcedRef.current.has(c.id) && Date.now() - Date.parse((j.call.ended_at || j.call.created_at)) < 120_000) {
        announcedRef.current.add(c.id);
        const statusLine = callText(langRef.current, STATUS_KEY[c.status] || 'completed', { name: c.contact_name, code: c.error_code || '' });
        const line = j.answer_line || statusLine;
        if (c.ripple_status === 'ready' && !offeredRef.current.has(c.id)) {
          offeredRef.current.add(c.id);
          const reply = await offerRipple(c, line);
          if (reply) say(reply);
        } else {
          say({ say: line });
        }
      }
    } catch { /* offline: the card keeps its last server state */ }
  }, [offerRipple]);

  useEffect(() => { void refresh(); }, [refresh]);
  // the timer only re-renders; the start time and the limit come from the server
  useEffect(() => {
    if (!call?.live || !call.answered_at) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [call?.live, call?.answered_at]);
  useDataChanged(refresh);

  const handle = useCallback(async (text: string, proposalPending: boolean): Promise<CallReply | null> => {
    const lang = langRef.current;
    const cmd = detectCallCommand(text);
    if (cmd?.kind === 'hangup') {
      const r = await fetch('/api/calls/hangup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang }) });
      const j = await r.json().catch(() => ({}));
      planRef.current = null;
      void refresh();
      return { say: j.say || j.message || callText(lang, 'noActiveCall') };
    }
    if (cmd?.kind === 'call') {
      setError(null);
      const r = await fetch('/api/calls/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError({ error: j.error || 'CALL_FAILED', message: j.message || '', next_step: j.next_step || '', fallback: j.fallback || null });
        setHidden(false);
        return { say: j.message || j.error };
      }
      planRef.current = { id: j.call.id, token: j.confirm_token };
      setCall(j.call);
      setHidden(false);
      return { say: [j.warning, j.say].filter(Boolean).join(' ') };
    }
    const plan = planRef.current;
    if (plan && !proposalPending && (text === YES || text === NO)) {
      planRef.current = null;
      if (text === NO) {
        await fetch(`/api/calls/${plan.id}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        void refresh();
        return { say: callText(lang, 'cancelled') };
      }
      const r = await fetch(`/api/calls/${plan.id}/dial`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm_token: plan.token }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError({ error: j.error || 'CALL_FAILED', message: j.message || '', next_step: j.next_step || '', fallback: j.fallback || null });
        void refresh();
        return { say: j.message || j.error };
      }
      void refresh();
      return { say: j.say };
    }
    return null;
  }, [refresh]);

  useEffect(() => {
    callController.handle = handle;
    return () => { callController.handle = null; };
  }, [handle]);

  const tap = (text: string) => { void handle(text, false).then((r) => { if (r) say(r); }); };
  const reOffer = () => { if (call) void offerRipple(call, answerLine).then((r) => { if (r) say(r); }); };

  const show = !hidden && (error || (call && (call.status === 'planned' || call.live || (call.ended && call.status !== 'cancelled' && call.status !== 'expired'))));
  if (!show) return null;
  const btn = 'rounded-md border border-[#3A3A3A] px-3 py-1 text-xs text-zinc-100 hover:border-zinc-300';
  const statusText = call ? (call.status === 'planned' ? '…' : callText(L, STATUS_KEY[call.status] || 'completed', { name: call.contact_name, code: call.error_code || '' })) : '';

  return (
    <div className="fixed bottom-24 left-4 z-40 w-[22rem] max-w-[calc(100vw-2rem)] space-y-2 rounded-xl border border-[#2F2F2F] bg-[#121212]/95 p-3 text-xs text-zinc-300 shadow-xl"
      data-testid="call-card" data-status={error && !call?.live ? 'error' : call?.status}>
      <div className="flex items-center justify-between">
        <span className="text-sm text-white">{callText(L, 'title')}{call ? ` · ${call.contact_name} ${call.phone_masked}` : ''}</span>
        <button type="button" data-voice="call-close" className="text-zinc-500 hover:text-zinc-200" onClick={() => { setHidden(true); setError(null); }} aria-label="close">✕</button>
      </div>
      {error && (
        <div className="space-y-1 rounded border border-amber-900/60 p-2 text-amber-200" data-testid="call-error">
          <div><span className="font-mono">{error.error}</span> — {error.message}</div>
          {error.next_step && <div className="text-amber-300/80">{error.next_step}</div>}
          {error.fallback?.whatsapp && <a href={error.fallback.whatsapp} target="_blank" rel="noreferrer" data-voice="call-fallback-wa" className={`${btn} inline-block`}>{callText(L, 'fallbackWa')}</a>}
        </div>
      )}
      {call && !error && (
        <>
          <div className="text-zinc-400">{call.intent === 'ask' ? '?' : '→'} "{call.topic}"</div>
          <div data-testid="call-status">{callText(L, 'statusLabel')}: <span className="text-zinc-100">{statusText}</span>
            {call.answered_at && (call.live || call.ended_at) && (
              <span className="ml-2 font-mono text-zinc-400" data-testid="call-timer">{elapsed(call.answered_at, call.live ? null : call.ended_at)} / {elapsed(null, null, call.limit_seconds)}</span>
            )}
          </div>
          {call.status === 'planned' && (
            <div className="flex gap-2">
              <button type="button" data-voice="call-dial-yes" className={btn} onClick={() => tap(YES)}>{tx('Haan')}</button>
              <button type="button" data-voice="call-dial-no" className={btn} onClick={() => tap(NO)}>{tx('Nahi')}</button>
            </div>
          )}
          {call.transcript.length > 0 && (
            <div>
              <div className="mb-1 text-xs text-zinc-500">{callText(L, 'transcript')}</div>
              <ul className="max-h-40 space-y-0.5 overflow-auto" data-testid="call-transcript">
                {call.transcript.map((l, i) => <li key={i} className={l.who === 'ai' ? 'text-zinc-400' : 'text-zinc-100'}>{l.who === 'ai' ? 'AI: ' : `${call.contact_name}: `}{l.text}</li>)}
              </ul>
            </div>
          )}
          {call.live && <button type="button" data-voice="call-hangup" className={btn} onClick={() => tap('call band karo')}>{tx('Call band karo')}</button>}
          {answerLine && <div className="text-zinc-100" data-testid="call-answer">{answerLine}</div>}
          {call.ripple_status === 'ready' && <button type="button" data-voice="call-ripple" className={btn} onClick={reOffer}>{tx('ChainMind update karo')}</button>}
          {call.ripple_status === 'done' && <div className="text-emerald-300">ChainMind ✓ {call.dependency_name} → {call.answer_date_text}</div>}
        </>
      )}
    </div>
  );
};
