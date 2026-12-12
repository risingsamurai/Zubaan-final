// client/ui/PanchOverlay.tsx — Panch: neutral voice mediation over an open dispute (global overlay).
// The server holds the state machine; this overlay shows it, sends what each side says, plays the existing
// customer clip, and records the customer's clip ONLY while the customer is asked for "haan". Panch suggests;
// the owner and the customer agree. Timers are a real clock (2 min a side, 1 min for each "haan").
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { detectPanchCommand, panchText, PANCH_SIDE_SECONDS, PANCH_HAAN_SECONDS, tx, type PanchPolicy } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';

export interface PanchReply { say: string; silent?: boolean }
export const panchController: { handle: ((text: string, hasPending: boolean) => Promise<PanchReply | null>) | null; active: () => boolean } = { handle: null, active: () => false };

interface Session {
  id: string; state: string; customer_name: string; item: string; commitment_id: number;
  statements: Array<{ side: 'owner' | 'customer'; text: string }>;
  findings: Array<{ topic: string; code: string }>; finding_lines: string[];
  options: Array<{ kind: string; amount: number; new_balance: number; above_limit: boolean }>; option_lines: string[];
  chosen: number | null; awaiting: null | 'owner_extra' | 'owner' | 'customer'; clip_sha: string | null; claims_source: string | null;
  record: { balance: number; chain_ok: boolean } | null;
}
type PolicyChange = Partial<PanchPolicy>;

const post = async (url: string, body: unknown = {}) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, j: (await r.json().catch(() => ({}))) as any };
};
const errLine = (j: any) => `${j.message || j.error || ''} ${j.next_step || ''}`.trim();
const blobToBase64 = (b: Blob) => new Promise<string>((resolve) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
  fr.onerror = () => resolve('');
  fr.readAsDataURL(b);
});

export const PanchOverlay: React.FC<{ language: string }> = ({ language }) => {
  const [session, setSessionState] = useState<Session | null>(null);
  const [lastLine, setLastLine] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const pendingPolicyRef = useRef<PolicyChange | null>(null);
  const langRef = useRef(language);
  langRef.current = language;
  const stepStartRef = useRef(Date.now());
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const setSession = (s: Session | null) => {
    const prev = sessionRef.current;
    if (!s || !prev || prev.state !== s.state || prev.awaiting !== s.awaiting) stepStartRef.current = Date.now();
    sessionRef.current = s; setSessionState(s);
  };
  const T = (k: Parameters<typeof panchText>[1], v: Record<string, string | number> = {}) => panchText(langRef.current, k, v);

  const refresh = useCallback(async () => {
    try { const j = await (await fetch('/api/panch')).json(); setSession(j.session); } catch { /* offline */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useDataChanged(refresh);

  const stopRecorder = (keep: boolean) => new Promise<Blob | null>((resolve) => {
    const rec = recRef.current;
    const done = () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const blob = keep && chunksRef.current.length ? new Blob(chunksRef.current, { type: rec?.mimeType || 'audio/webm' }) : null;
      recRef.current = null; streamRef.current = null; chunksRef.current = []; setRecording(false);
      resolve(blob);
    };
    if (!rec || rec.state === 'inactive') { done(); return; }
    rec.onstop = done;
    try { rec.stop(); } catch { done(); }
  });
  const startRecorder = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm'].find((m) => (window as any).MediaRecorder?.isTypeSupported?.(m)) || '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
      rec.start(250);
      recRef.current = rec; streamRef.current = stream; setRecording(true);
    } catch { setRecording(false); /* no recorder: the settlement is still recorded, without a clip */ }
  };

  const apply = (j: any): PanchReply => {
    if (j.closed) setSession(null); else if (j.session) setSession(j.session);
    if (j.record_customer) void startRecorder();
    return { say: j.say || '' };
  };

  const playClip = () => {
    const sha = sessionRef.current?.clip_sha;
    if (sha) void new Audio(`/api/audio/${sha}`).play().catch(() => {});
  };

  const handle = useCallback(async (text: string, hasPending: boolean): Promise<PanchReply | null> => {
    const cmd = detectPanchCommand(text);
    const s = sessionRef.current;
    // policy by voice: read back, then "haan"
    const pol = pendingPolicyRef.current;
    if (pol && !s && !hasPending && (cmd?.kind === 'yes' || cmd?.kind === 'no')) {
      pendingPolicyRef.current = null;
      if (cmd.kind === 'no') return { say: T('policyNotSaved') };
      const { ok, j } = await post('/api/panch/policy', { policy: pol });
      return { say: ok ? T('policySaved') : errLine(j) };
    }
    if (cmd?.kind === 'policy_show') {
      const p = await (await fetch('/api/panch/policy')).json();
      return { say: T('policyRead', { pct: p.max_discount_pct, amount: `₹${p.max_discount_amount}`, defer: p.allow_defer ? tx('Haan') : tx('Nahi') }) };
    }
    if (cmd?.kind === 'policy_pct' || cmd?.kind === 'policy_amount' || cmd?.kind === 'policy_defer') {
      const change: PolicyChange = cmd.kind === 'policy_pct' ? { max_discount_pct: cmd.value } : cmd.kind === 'policy_amount' ? { max_discount_amount: cmd.value } : { allow_defer: cmd.value };
      pendingPolicyRef.current = change;
      const what = cmd.kind === 'policy_pct' ? `${cmd.value}%` : cmd.kind === 'policy_amount' ? `₹${cmd.value}` : (cmd.value ? tx('Baad mein: haan') : tx('Baad mein: nahi'));
      return { say: T('policyConfirm', { what }) };
    }
    if (cmd?.kind === 'open') {
      if (s) await post('/api/panch/close');
      const { ok, j } = await post('/api/panch/open', { name: cmd.name, lang: langRef.current });
      return ok ? apply(j) : { say: errLine(j) };
    }
    if (!s) return null;
    if (cmd?.kind === 'close') { await stopRecorder(false); const { j } = await post('/api/panch/close'); setSession(null); return { say: j.say || T('closed') }; }
    if (cmd?.kind === 'play') { playClip(); return { say: s.clip_sha ? '' : T('noClip'), silent: Boolean(s.clip_sha) }; }
    if (s.state === 'SIDE_A' || s.state === 'SIDE_B') {
      if (cmd?.kind === 'done') { const { ok, j } = await post('/api/panch/next'); return ok ? apply(j) : { say: errLine(j) }; }
      const { ok, j } = await post('/api/panch/hear', { text });
      if (ok) setSession(j.session);
      return { say: '', silent: true }; // each side speaks without interruption
    }
    if (s.state === 'OPTIONS') {
      if (cmd?.kind === 'choose') { const { ok, j } = await post('/api/panch/choose', { index: cmd.index }); return ok ? apply(j) : { say: errLine(j) }; }
      return { say: `${T('unclear')} ${T('chooseWhich')}` };
    }
    if ((s.state === 'SETTLE' || s.state === 'DEFER') && s.awaiting) {
      if (cmd?.kind !== 'yes' && cmd?.kind !== 'no') return { say: `${T('unclear')} ${s.awaiting === 'customer' ? T('askCustomer') : T('askOwner')}` };
      if (s.awaiting === 'customer') {
        const blob = await stopRecorder(cmd.kind === 'yes');
        const clip_b64 = blob ? await blobToBase64(blob) : '';
        const { ok, j } = await post('/api/panch/answer', { yes: cmd.kind === 'yes', clip_b64, clip_mime: blob?.type || '' });
        return ok ? apply(j) : { say: errLine(j) };
      }
      const { ok, j } = await post('/api/panch/answer', { yes: cmd.kind === 'yes' });
      return ok ? apply(j) : { say: errLine(j) };
    }
    return null;
  }, []);

  useEffect(() => {
    panchController.handle = handle;
    panchController.active = () => Boolean(sessionRef.current) || Boolean(pendingPolicyRef.current);
    return () => { panchController.handle = null; panchController.active = () => false; };
  }, [handle]);

  // real-clock timeouts: 2 minutes a side, 1 minute for each "haan"
  useEffect(() => {
    if (!session) { setLeft(null); return; }
    const limit = session.state === 'SIDE_A' || session.state === 'SIDE_B' ? PANCH_SIDE_SECONDS : session.awaiting ? PANCH_HAAN_SECONDS : null;
    if (limit == null) { setLeft(null); return; }
    let fired = false;
    const id = setInterval(() => {
      const l = Math.max(0, limit - Math.floor((Date.now() - stepStartRef.current) / 1000));
      setLeft(l);
      if (l === 0 && !fired) {
        fired = true;
        void (async () => {
          if (session.awaiting === 'customer') await stopRecorder(false);
          const { ok, j } = await post('/api/panch/timeout', { kind: session.awaiting ? 'haan' : 'side' });
          const r = ok ? apply(j) : { say: errLine(j) };
          setLastLine(r.say);
          window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail: r }));
        })();
      }
    }, 500);
    return () => clearInterval(id);
  }, [session?.state, session?.awaiting]);

  const tap = (text: string) => {
    void handle(text, false).then((r) => {
      if (!r || r.silent) return;
      setLastLine(r.say);
      window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail: r }));
    });
  };

  if (!session) return null;
  const btn = 'rounded-md border border-[#3A3A3A] px-3 py-1.5 text-sm text-zinc-100 hover:border-zinc-300';
  const stepName: Record<string, string> = { SIDE_A: tx('Dukaandaar ki baat'), SIDE_B: tx('Grahak ki baat'), EVIDENCE: tx('Record'), OPTIONS: tx('Raaste'), SETTLE: tx('Haan chahiye'), DEFER: tx('Haan chahiye') };
  const ORD = ['pehla', 'doosra', 'teesra'];

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-3xl rounded-t-2xl border border-[#3A3A3A] bg-[#111] p-4 shadow-2xl" data-testid="panch" data-state={session.state} data-awaiting={session.awaiting || ''}>
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-zinc-100">{tx('Panch')} · {session.customer_name} · {session.item}</div>
        <div className="flex items-center gap-2">
          {left != null && <span className="tabular-nums text-xs text-zinc-400" data-testid="panch-timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}
          <button type="button" data-voice="panch-close" className={btn} onClick={() => tap('panch band karo')}>{tx('Panch band karo')}</button>
        </div>
      </div>
      <div className="mt-1 text-xs text-amber-200" data-testid="panch-step">{stepName[session.state] || session.state}</div>
      <p className="mt-1 text-xs text-zinc-500">{tx('Panch sirf sujhav deta hai; tay aap dono karte hain.')}</p>

      {session.statements.length > 0 && (
        <ol className="mt-2 max-h-28 space-y-0.5 overflow-auto text-xs" data-testid="panch-statements">
          {session.statements.map((st, i) => <li key={i} className="text-zinc-300"><span className="text-zinc-500">{st.side === 'owner' ? tx('Dukaandaar') : tx('Grahak')}:</span> {st.text}</li>)}
        </ol>
      )}
      {(session.state === 'SIDE_A' || session.state === 'SIDE_B') && (
        <button type="button" data-voice="panch-done" className={`${btn} mt-2`} onClick={() => tap('bas')}>{tx('Bas, baat khatam')}</button>
      )}

      {session.finding_lines.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm" data-testid="panch-findings">
          {session.finding_lines.map((l, i) => (
            <li key={i} data-code={session.findings[i]?.code} className={session.findings[i]?.code === 'VERIFY_FAIL' ? 'text-red-300' : 'text-zinc-200'}>{l}</li>
          ))}
        </ul>
      )}
      {session.clip_sha && session.state !== 'SIDE_A' && session.state !== 'SIDE_B' && (
        <button type="button" data-voice="panch-play" className={`${btn} mt-2`} onClick={() => playClip()}>{tx('Clip sunao')}</button>
      )}

      {session.options.length > 0 && (
        <div className="mt-3 grid gap-2 md:grid-cols-3" data-testid="panch-options">
          {session.options.map((o, i) => (
            <button key={i} type="button" data-voice="panch-option" data-index={i + 1} data-kind={o.kind} data-chosen={session.chosen === i ? 'true' : 'false'}
              className={`rounded-lg border p-2 text-left text-sm ${session.chosen === i ? 'border-amber-400 text-amber-100' : 'border-[#333] text-zinc-200'}`}
              onClick={() => tap(ORD[i])}>
              <div className="text-xs text-zinc-500">{i + 1}</div>
              <div>{session.option_lines[i]}</div>
              {o.above_limit && <div className="text-xs text-amber-300">{tx('Seema se zyada')}</div>}
            </button>
          ))}
        </div>
      )}

      {session.awaiting && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-900/60 p-2 text-sm text-amber-200" data-testid="panch-awaiting">
          <span>{session.awaiting === 'customer' ? tx('Grahak ki haan') : tx('Dukaandaar ki haan')}{recording ? ' ●' : ''}</span>
          <button type="button" data-voice="panch-yes" className={btn} onClick={() => tap('haan')}>{tx('Haan')}</button>
          <button type="button" data-voice="panch-no" className={btn} onClick={() => tap('nahi')}>{tx('Nahi')}</button>
        </div>
      )}
      {lastLine && <p className="mt-2 text-xs text-zinc-400">{lastLine}</p>}
    </div>
  );
};

/** Settings: Panch rules (also set by voice: "panch chhoot seema 10 percent"). */
export const PanchPolicySettings: React.FC = () => {
  const [p, setP] = useState<PanchPolicy | null>(null);
  const [saved, setSaved] = useState('');
  const load = useCallback(async () => { try { setP(await (await fetch('/api/panch/policy')).json()); } catch { /* offline */ } }, []);
  useEffect(() => { void load(); }, [load]);
  useDataChanged(load);
  if (!p) return null;
  const save = async () => { const { ok, j } = await post('/api/panch/policy', { policy: p }); setSaved(ok ? tx('Save hua') : errLine(j)); };
  const inp = 'w-24 rounded border border-[#333] bg-black px-2 py-1 text-sm text-zinc-100';
  return (
    <section className="space-y-2 rounded-xl border border-[#2F2F2F] p-4" data-testid="panch-policy">
      <div className="text-sm font-semibold text-zinc-100">{tx('Panch ke niyam')}</div>
      <p className="text-xs text-zinc-500">{tx('Panch is seema tak chhoot sujha sakta hai; zyada par aapki ek aur haan chahiye.')}</p>
      <label className="flex items-center gap-2 text-sm text-zinc-300">{tx('Chhoot seema %')}
        <input type="number" min={0} max={50} data-voice="panch-policy-pct" className={inp} value={p.max_discount_pct} onChange={(e) => setP({ ...p, max_discount_pct: Number(e.target.value) })} />
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-300">{tx('Chhoot seema ₹')}
        <input type="number" min={0} data-voice="panch-policy-amount" className={inp} value={p.max_discount_amount} onChange={(e) => setP({ ...p, max_discount_amount: Number(e.target.value) })} />
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-300">
        <input type="checkbox" data-voice="panch-policy-defer" checked={p.allow_defer} onChange={(e) => setP({ ...p, allow_defer: e.target.checked })} />{tx('"Baad mein baat" ka raasta')}
      </label>
      <button type="button" data-voice="panch-policy-save" className="rounded-md border border-[#3A3A3A] px-3 py-1.5 text-sm text-zinc-100" onClick={() => void save()}>{tx('Niyam save karo')}</button>
      {saved && <span className="ml-2 text-xs text-zinc-400" data-testid="panch-policy-saved">{saved}</span>}
    </section>
  );
};
