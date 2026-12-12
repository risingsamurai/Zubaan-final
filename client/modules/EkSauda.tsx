// client/modules/EkSauda.tsx — Do Zubaan, Ek Sauda: the counter interpreter page and its controller.
// While it is on, Gemini's own replies and tools are paused (App isPaused) and every heard turn comes here.
// The server translates one turn at a time (POST /api/interpret/turn); CODE decides who spoke, checks every number,
// works out the deal, makes both read-backs (templates) and decides the customer's yes. The deal is saved only
// through the EXISTING order proposal and the owner's yes in App's gate. No audio is kept here.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  tx, getUiLang, parseInterpreterCommand, isDealCue, customerLine, customerReply, interpOwnerLine, interpLangName,
  interpLangNative, isInterpLang, INTERP_LANGS, INTERP_REVIEWED, type InterpLang,
} from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip, rupees } from '../ui/Page';

export interface InterpReply { say: string; silent?: boolean }
export const interpreterController: {
  handle: ((said: string, hasPending: boolean) => Promise<InterpReply | null>) | null;
  active: () => boolean;
  open: (lang: string | null) => void;
} = { handle: null, active: () => false, open: () => {} };

type Speaker = 'owner' | 'customer';
interface Check { source: number[]; missing: number[]; extra: number[]; ok: boolean }
interface Turn { id: number; speaker: Speaker; text: string; lang: string | null; translation: string; to: string | null; at: number; check: Check | null }
interface Warning { text: string; check: Check | null; at: number }
interface Question { field: string; party: Speaker; text_owner: string; text_customer: string | null }
interface DealCard { id: number; proposalId: number; ownerReadback: string; customerReadback: string; customerName: string; total: number; ownerStatus: 'pending' | 'saved' | 'dropped'; customerStatus: 'pending' | 'confirmed' | 'declined' }
interface Recent { items: Array<{ id: number; customer_name: string; customer_lang: string; status: string; customer_status: string; total_amount: number; commitment_id: number | null; created_at: string }>; counts: { today: number; saved: number; customer_confirmed: number } }

export interface EkSaudaProps {
  language: string;
  /** Say one line through the app's voice and wait for it. */
  speak: (line: string) => Promise<void>;
  /** The EXISTING pending-proposal path: show it and read it back to the owner (the owner's yes saves it). */
  presentProposal: (proposal: any) => Promise<void>;
  /** After the save: the existing send_to_customer tool (WhatsApp ask → yes → open; the owner presses send). */
  sendToCustomer: (name: string) => Promise<void>;
  /** Wait until the app's voice is quiet (a line App is saying). */
  waitQuiet: () => Promise<void>;
  /** The id of the write waiting for the owner's yes (App state), or null. */
  pendingProposalId: number | null;
  /** On / off and the two languages (App: the pill label and the extra transcription language). */
  onState: (s: { active: boolean; owner: string; customer: string | null }) => void;
}

const post = async (url: string, body: unknown) => {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, j: (await r.json().catch(() => ({}))) as any };
  } catch {
    return { ok: false, status: 0, j: {} as any };
  }
};
const timeOf = (ms: number) => new Date(ms).toLocaleTimeString(getUiLang() === 'en' ? 'en-IN' : 'hi-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const hasLatin = (s: string) => /[A-Za-z]/.test(s);

export const EkSauda: React.FC<EkSaudaProps> = ({ language, speak, presentProposal, sendToCustomer, waitQuiet, pendingProposalId, onState }) => {
  const owner: 'hi' | 'en' = String(language).startsWith('en') ? 'en' : 'hi';
  const [active, setActiveState] = useState(false);
  const [customer, setCustomerState] = useState<InterpLang | null>(null);
  const [pick, setPick] = useState<string>('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [warning, setWarning] = useState<Warning | null>(null);
  const [unclear, setUnclearState] = useState<string | null>(null);
  const [nextTap, setNextTapState] = useState<Speaker | null>(null);
  const [detected, setDetected] = useState<InterpLang | null>(null);
  const [question, setQuestionState] = useState<Question | null>(null);
  const [deal, setDealState] = useState<DealCard | null>(null);
  const [customerView, setCustomerView] = useState(false);
  const [bigLine, setBigLine] = useState<{ text: string; lang: string } | null>(null);
  const [lastLine, setLastLine] = useState('');
  const [error, setError] = useState('');
  const [recent, setRecent] = useState<Recent | null>(null);

  // refs: the controller is called from App's voice path, outside React's render cycle
  const activeRef = useRef(false);
  const customerRef = useRef<InterpLang | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  const unclearRef = useRef<string | null>(null);
  const nextTapRef = useRef<Speaker | null>(null);
  const questionRef = useRef<Question | null>(null);
  const dealDataRef = useRef<any>(null);
  const dealRef = useRef<DealCard | null>(null);
  const readbackEndedRef = useRef<number | null>(null);
  const proposalIdRef = useRef<number | null>(null);
  const sawPendingRef = useRef(false);
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const speakRef = useRef(speak); speakRef.current = speak;
  const presentRef = useRef(presentProposal); presentRef.current = presentProposal;
  const sendRef = useRef(sendToCustomer); sendRef.current = sendToCustomer;
  const quietRef = useRef(waitQuiet); quietRef.current = waitQuiet;
  const onStateRef = useRef(onState); onStateRef.current = onState;
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const turnIdRef = useRef(0);

  const setActive = (v: boolean) => { activeRef.current = v; setActiveState(v); };
  const setCustomer = (l: InterpLang | null) => { customerRef.current = l; setCustomerState(l); };
  const setUnclear = (t: string | null) => { unclearRef.current = t; setUnclearState(t); };
  const setNextTap = (s: Speaker | null) => { nextTapRef.current = s; setNextTapState(s); };
  const setQuestion = (q: Question | null) => { questionRef.current = q; setQuestionState(q); };
  const setDeal = (d: DealCard | null) => { dealRef.current = d; setDealState(d); };
  const addTurn = (t: Omit<Turn, 'id' | 'at'>) => {
    const turn: Turn = { ...t, id: ++turnIdRef.current, at: Date.now() };
    turnsRef.current = [...turnsRef.current, turn];
    setTurns(turnsRef.current);
    return turn;
  };

  useEffect(() => { onStateRef.current({ active, owner, customer }); }, [active, owner, customer]);

  const refresh = useCallback(async () => {
    try { const r = await fetch('/api/interpret/recent'); if (r.ok) setRecent(await r.json()); } catch { /* offline */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useDataChanged(refresh);

  /** One line said aloud (owner language, or the customer's), shown under the header too. */
  const say = async (line: string, forCustomer?: string) => {
    if (!line) return;
    setLastLine(line);
    if (forCustomer) setBigLine({ text: line, lang: forCustomer });
    await speakRef.current(line);
  };
  const ownerLine = (key: Parameters<typeof interpOwnerLine>[1], vars: Record<string, string> = {}) => interpOwnerLine(ownerRef.current, key, vars);
  const consent = async (lang: InterpLang) => { await say(customerLine(lang, 'consent'), lang); };
  const errText = (j: any) => String(j?.message || j?.error || tx('Server se jawab nahi aaya. Phir se dabayein.'));

  // ── start / stop / language ──
  const open = async (lang: string | null) => {
    const l = isInterpLang(lang) ? lang : null;
    setActive(true);
    turnsRef.current = []; setTurns([]);
    setCustomer(l);
    setPick(l || '');
    setDetected(null);
    setWarning(null); setUnclear(null); setNextTap(null); setQuestion(null); setError('');
    dealDataRef.current = null;
    if (dealRef.current && dealRef.current.ownerStatus !== 'pending') setDeal(null);
    await say(ownerLine('started', { lang: l ? interpLangName(l) : tx('pehli baat se pehchaanungi') }));
    if (l && l !== ownerRef.current) await consent(l);
    else if (l) await say(ownerLine('sameLang'));
  };
  const stop = async () => {
    setActive(false);
    setUnclear(null); setNextTap(null); setQuestion(null);
    await say(ownerLine('stopped'));
  };
  const setLang = async (l: InterpLang) => {
    setCustomer(l);
    setPick(l);
    setDetected(null);
    await say(ownerLine('langSet', { lang: interpLangName(l) }));
    if (l === ownerRef.current) await say(ownerLine('sameLang'));
    else await consent(l);
  };

  // ── the deal: code works it out from the turns, one question at a time, then the EXISTING proposal ──
  const dealTurns = () => turnsRef.current
    .map((t) => ({ speaker: t.speaker, text: t.speaker === 'owner' ? t.text : t.translation }))
    .filter((t) => t.text.trim());
  const afterDealStep = async (j: any) => {
    dealDataRef.current = j.deal;
    if (j.question) {
      const q: Question = j.question;
      setQuestion(q);
      if (q.party === 'customer' && q.text_customer && customerRef.current) await say(q.text_customer, customerRef.current);
      else await say(q.text_owner);
      return;
    }
    setQuestion(null);
    await propose();
  };
  const makeDeal = async () => {
    const c = customerRef.current;
    if (!c || !turnsRef.current.length) { await say(ownerLine('notDeal')); return; }
    await say(ownerLine('drafting'));
    const { ok, j } = await post('/api/interpret/deal', { turns: dealTurns(), owner_lang: ownerRef.current, customer_lang: c });
    if (!ok) { setError(errText(j)); await say(errText(j)); return; }
    await afterDealStep(j);
  };
  const answer = async (q: Question, text: string) => {
    const c = customerRef.current;
    if (!c) return;
    const { ok, j } = await post('/api/interpret/answer', { deal: dealDataRef.current, field: q.field, text, owner_lang: ownerRef.current, customer_lang: c });
    if (!ok) {
      // the answer did not fit: the same question again, to the same side
      const again: Question = j.question || q;
      setQuestion(again);
      if (again.party === 'customer' && again.text_customer) await say(`${customerLine(c, 'repeat')} ${again.text_customer}`, c);
      else await say(`${errText(j)} ${again.text_owner}`);
      return;
    }
    await afterDealStep(j);
  };
  const propose = async () => {
    const c = customerRef.current;
    if (!c || !dealDataRef.current) return;
    const { ok, j } = await post('/api/interpret/propose', { deal: dealDataRef.current, owner_lang: ownerRef.current, customer_lang: c });
    if (!ok) { setError(errText(j)); await say(errText(j)); return; }
    const card: DealCard = {
      id: Number(j.id), proposalId: Number(j.proposal?.id), ownerReadback: String(j.owner_readback || ''), customerReadback: String(j.customer_readback || ''),
      customerName: String(j.payload?.customer_name || ''), total: Number(j.payload?.total_amount || 0), ownerStatus: 'pending', customerStatus: 'pending',
    };
    setDeal(card);
    readbackEndedRef.current = null;
    proposalIdRef.current = card.proposalId;
    sawPendingRef.current = false;
    // the owner's read-back and yes: the EXISTING pending-proposal path in App
    await presentRef.current(j.proposal);
    // then the customer's read-back, in the customer's language (template); the 30 s window starts when it ends
    await say(card.customerReadback, c);
    readbackEndedRef.current = Date.now();
  };
  const customerAnswer = async (text: string, lang: string) => {
    const d = dealRef.current;
    if (!d) return;
    const { ok, j } = await post('/api/interpret/customer-reply', { id: d.id, text, lang, readback_ended_at: readbackEndedRef.current });
    if (!ok) { setError(errText(j)); await say(errText(j)); return; }
    if (j.customer_status === 'confirmed' || j.customer_status === 'declined') setDeal({ ...d, customerStatus: j.customer_status });
    setLastLine(String(j.line_owner || ''));
    if (j.result === 'late' && customerRef.current) {
      // too late for that yes: the customer hears the read-back again, and the window starts over
      await say(`${customerLine(customerRef.current, 'repeat')} ${d.customerReadback}`, customerRef.current);
      readbackEndedRef.current = Date.now();
      return;
    }
    if (j.line_customer && customerRef.current) await say(String(j.line_customer), customerRef.current);
    if (j.line_owner) await say(String(j.line_owner));
    if (j.result === 'unclear') readbackEndedRef.current = Date.now();
  };

  // ── one turn: translate on the server, then speak the translation to the other side ──
  const turn = async (text: string, tapped: Speaker | null) => {
    const c = customerRef.current;
    setWarning(null);
    const { ok, status, j } = await post('/api/interpret/turn', { text, owner_lang: ownerRef.current, customer_lang: c, tapped });
    if (!ok) {
      if (status === 422 && j.error === 'INTERPRET_NUMBER_MISMATCH') {
        // a number changed: nothing is spoken to the other side
        setWarning({ text, check: j.check || null, at: Date.now() });
        await say(ownerLine('numberFail'));
        return;
      }
      setError(errText(j));
      await say(status === 503 ? ownerLine('noModel') : errText(j));
      return;
    }
    setError('');
    if (j.speaker === 'unclear') {
      setUnclear(text);
      await say(ownerLine('whoSaid'));
      return;
    }
    setUnclear(null);
    const speaker: Speaker = j.speaker;
    // the customer's language heard from the first sentence: said to the owner, who can correct it ("no, Telugu")
    if (!c && isInterpLang(j.detected_customer_lang)) {
      const l = j.detected_customer_lang as InterpLang;
      setCustomer(l); setPick(l); setDetected(l);
      await say(ownerLine('detected', { lang: interpLangName(l) }));
      await consent(l);
    }
    const t = addTurn({ speaker, text, lang: j.from || j.lang || null, translation: String(j.translation || ''), to: j.to || null, check: j.check || null });
    if (t.translation) await say(t.translation, speaker === 'owner' ? (t.to || undefined) : undefined);
    // a short "done" / "pakka" (in the owner's language) closes the haggle
    const ownerText = speaker === 'owner' ? t.text : t.translation;
    if (ownerText && isDealCue(ownerText) && dealRef.current?.ownerStatus !== 'pending') await makeDeal();
  };

  const run = async (said: string, hasPending: boolean): Promise<InterpReply | null> => {
    const text = said.trim();
    if (!text) return null;
    const cmd = parseInterpreterCommand(text, activeRef.current);
    if (cmd?.kind === 'start') {
      if (activeRef.current && cmd.lang) await setLang(cmd.lang);
      else if (!activeRef.current) await open(cmd.lang);
      return { say: '', silent: true };
    }
    if (!activeRef.current) return null;
    if (cmd?.kind === 'stop') { await stop(); return { say: '', silent: true }; }
    if (cmd?.kind === 'set_lang') { await setLang(cmd.lang); return { say: '', silent: true }; }
    if (cmd?.kind === 'make_deal') { await makeDeal(); return { say: '', silent: true }; }

    // the customer's yes / no to the customer read-back (their own language; code decides)
    const c = customerRef.current;
    const d = dealRef.current;
    if (c && d && d.customerStatus === 'pending' && d.ownerStatus !== 'dropped' && readbackEndedRef.current != null) {
      const r = customerReply(text, c);
      if (r !== 'unclear') { await customerAnswer(text, c); return { say: '', silent: true }; }
    }
    // a deal question waiting: this turn is its answer (the customer's words go through the translation first)
    const q = questionRef.current;
    if (q && !hasPending) {
      if (q.party === 'customer' && c) {
        const { ok, j } = await post('/api/interpret/turn', { text, owner_lang: ownerRef.current, customer_lang: c, tapped: 'customer' });
        if (!ok) { await say(j.error === 'INTERPRET_NUMBER_MISMATCH' ? ownerLine('numberFail') : errText(j)); return { say: '', silent: true }; }
        const tr = String(j.translation || '');
        addTurn({ speaker: 'customer', text, lang: c, translation: tr, to: ownerRef.current, check: j.check || null });
        await answer(q, q.field === 'customer' && hasLatin(text) ? text : (tr || text));
      } else {
        addTurn({ speaker: 'owner', text, lang: ownerRef.current, translation: '', to: null, check: null });
        await answer(q, text);
      }
      return { say: '', silent: true };
    }
    const tapped = nextTapRef.current;
    setNextTap(null);
    await turn(text, tapped);
    return { say: '', silent: true };
  };

  // one turn at a time, in order
  const handle = useCallback((said: string, hasPending: boolean): Promise<InterpReply | null> => {
    const p = chainRef.current.then(() => run(said, hasPending), () => run(said, hasPending));
    chainRef.current = p.catch(() => null);
    return p.catch(() => ({ say: '', silent: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const queue = (fn: () => Promise<void>) => { chainRef.current = chainRef.current.then(fn, fn).catch(() => null); };

  useEffect(() => {
    interpreterController.handle = handle;
    interpreterController.active = () => activeRef.current;
    interpreterController.open = (lang) => queue(() => open(lang));
    (window as any).__zubaanInterp = {
      state: () => ({ active: activeRef.current, owner: ownerRef.current, customer: customerRef.current, turns: turnsRef.current.length, dealId: dealRef.current?.id ?? null, customerStatus: dealRef.current?.customerStatus ?? null }),
    };
    return () => {
      interpreterController.handle = null;
      interpreterController.active = () => false;
      interpreterController.open = () => {};
      activeRef.current = false;
      onStateRef.current({ active: false, owner: ownerRef.current, customer: null });
      delete (window as any).__zubaanInterp;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  // the owner's yes or no in App's gate closed the proposal: saved → the existing WhatsApp offer; else not saved
  useEffect(() => {
    const mine = proposalIdRef.current;
    if (mine == null) return;
    if (pendingProposalId === mine) { sawPendingRef.current = true; return; }
    if (!sawPendingRef.current) return;
    proposalIdRef.current = null;
    const d = dealRef.current;
    if (!d) return;
    queue(async () => {
      let status = 'proposed';
      for (let i = 0; i < 6 && status === 'proposed'; i++) {
        try { const r: Recent = await (await fetch('/api/interpret/recent')).json(); setRecent(r); status = r.items.find((x) => x.id === d.id)?.status || 'proposed'; } catch { /* offline */ }
        if (status === 'proposed') await new Promise((res) => setTimeout(res, 300));
      }
      const cur = dealRef.current && dealRef.current.id === d.id ? dealRef.current : d;
      if (status === 'saved') {
        setDeal({ ...cur, ownerStatus: 'saved' });
        await quietRef.current();
        if (cur.customerName) await sendRef.current(cur.customerName);
      } else {
        setDeal({ ...cur, ownerStatus: 'dropped' });
      }
    });
  }, [pendingProposalId]);

  // ── taps (same paths as voice) ──
  const tapStart = () => queue(() => open(pick || null));
  const tapStop = () => queue(() => stop());
  const tapLang = (v: string) => {
    setPick(v);
    if (activeRef.current && isInterpLang(v)) queue(() => setLang(v));
  };
  const tapSpeaker = (s: Speaker) => {
    const pending = unclearRef.current;
    if (pending) { setUnclear(null); queue(() => turn(pending, s)); }
    else setNextTap(s);
  };
  const tapMakeDeal = () => queue(() => makeDeal());
  const tapCustomer = (yes: boolean) => {
    const c = customerRef.current || 'en';
    queue(() => customerAnswer(yes ? 'yes' : 'no', c));
  };

  // ── view ──
  const ownerTurns = turns.filter((t) => t.speaker === 'owner');
  const customerTurns = turns.filter((t) => t.speaker === 'customer');
  const checked = turns.filter((t) => t.check && t.check.source.length > 0);
  const checksOk = checked.filter((t) => t.check?.ok).length;
  const unreviewed = customer && !INTERP_REVIEWED.includes(customer);
  const langTag = (l: string | null) => (l ? l.toUpperCase() : '');
  const tapCls = 'zb-btn es-tap';
  const statusText = {
    owner: { pending: tx('Dukaandaar: haan ka intezaar'), saved: tx('Dukaandaar: save hua'), dropped: tx('Dukaandaar: save nahi hua') },
    customer: { pending: tx('Grahak: haan ka intezaar'), confirmed: tx('Grahak: haan kaha'), declined: tx('Grahak: haan nahi kaha') },
  };
  const tone = (s: string) => (s === 'saved' || s === 'confirmed' ? 'ok' : s === 'pending' ? 'wait' : 'bad') as 'ok' | 'wait' | 'bad';

  const turnRow = (t: Turn) => (
    <li key={t.id} data-testid="es-turn" data-speaker={t.speaker} data-lang={t.lang || ''} className="rounded-lg border border-[#262626] p-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span className="font-mono uppercase">{langTag(t.lang)}{t.to ? ` → ${langTag(t.to)}` : ''}</span>
        <span>{timeOf(t.at)}</span>
      </div>
      <div className="mt-1 text-sm text-zinc-100">{t.text}</div>
      {t.translation
        ? <div className="mt-1 text-sm text-sky-200" data-testid="es-translation">{t.translation}</div>
        : !customer && t.speaker === 'owner' ? <div className="mt-1 text-xs text-zinc-500">{tx('Anuvaad nahi hua: grahak ki bhasha abhi pata nahi')}</div> : null}
    </li>
  );

  return (
    <div className="zb-page" data-testid="es-page" data-active={active ? 'true' : 'false'}>
      <PageHead
        title={tx('Do Zubaan, Ek Sauda')}
        sub={tx('Counter par dubhashiya: aap apni bhasha mein, grahak apni bhasha mein.')}
        actions={<>
          <label className="sr-only" htmlFor="es-lang">{tx('Grahak ki bhasha')}</label>
          <select id="es-lang" data-voice="es-lang" className="zb-btn es-tap" value={pick} onChange={(e) => tapLang(e.target.value)} aria-label={tx('Grahak ki bhasha')}>
            <option value="">{tx('Grahak ki bhasha')}</option>
            {INTERP_LANGS.map((l) => <option key={l} value={l}>{interpLangNative(l)}</option>)}
          </select>
          {!active && <button type="button" data-voice="es-start" className="zb-btn zb-btn-primary es-tap" onClick={tapStart}>{tx('Interpreter shuru karo')}</button>}
          {active && <button type="button" data-voice="es-stop" className="zb-btn es-tap" onClick={tapStop}>{tx('Interpreter band karo')}</button>}
          {active && <button type="button" data-voice="es-make-deal" className="zb-btn es-tap" onClick={tapMakeDeal}>{tx('Sauda likho')}</button>}
          <button type="button" data-voice="es-customer-view" aria-pressed={customerView} className="zb-btn es-tap" onClick={() => setCustomerView((v) => !v)}>{tx('Grahak ka view')}</button>
        </>}
      />

      <Metrics testid="es-metrics" items={[
        { label: tx('Baari'), value: turns.length, testid: 'es-metric-turns' },
        { label: tx('Number jaanch'), value: checked.length ? `${checksOk}/${checked.length}` : '—', tone: checked.length ? (checksOk === checked.length && !warning ? 'ok' : 'wait') : undefined, testid: 'es-metric-checks' },
        { label: tx('Aaj ke saude'), value: recent ? recent.counts.today : '—', testid: 'es-metric-deals' },
        { label: tx('Grahak ne pakka kiya'), value: recent ? recent.counts.customer_confirmed : '—', tone: recent && recent.counts.customer_confirmed ? 'ok' : undefined, testid: 'es-metric-confirmed' },
      ]} />

      {active && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Chip tone="ok">{tx('Interpreter chalu')}</Chip>
          <span className="font-mono text-xs uppercase text-zinc-400">{owner.toUpperCase()} ⇄ {customer ? customer.toUpperCase() : '?'}</span>
          {customer && <span className="text-zinc-300" data-lang-native>{interpLangNative(customer)}</span>}
          {detected && <span className="text-xs text-amber-200" data-testid="es-detected-lang">{tx('Bhasha pehchaani:')} {interpLangName(detected)}</span>}
          {unreviewed && <span data-testid="es-unreviewed"><Chip tone="wait">{tx('Machine anuvaad, kisi ne jaancha nahi')}</Chip></span>}
        </div>
      )}
      {lastLine && <p className="text-xs text-zinc-400" data-testid="es-last-line">{lastLine}</p>}
      {error && <p className="text-xs text-red-300" data-testid="es-error">{error}</p>}

      {active && customer && customer !== owner && (
        <div className="rounded-lg border border-[#262626] p-2 text-sm" data-testid="es-consent">
          <div className="text-zinc-200">{customerLine(owner, 'consent')}</div>
          <div className="mt-1 text-zinc-400" data-lang-native>{customerLine(customer, 'consent')}</div>
        </div>
      )}

      {customerView && (
        <div className="rounded-xl border border-sky-900/60 bg-[#0b1218] p-4" data-testid="es-customer-panel">
          <div className="text-xs uppercase tracking-wide text-sky-300">{tx('Grahak ke liye')}</div>
          <div className="mt-2 text-[32px] leading-snug text-white" data-lang-native>
            {bigLine ? bigLine.text : (customer ? customerLine(customer, 'consent') : '—')}
          </div>
        </div>
      )}

      {active && (
        <div className="flex flex-wrap items-center gap-2" data-testid="es-taps">
          <span className="text-xs text-zinc-400">{tx('Agla bolne wala')}:</span>
          <button type="button" data-voice="es-tap-owner" aria-pressed={nextTap === 'owner'} className={`${tapCls} ${nextTap === 'owner' || unclear ? 'zb-btn-primary' : ''}`} onClick={() => tapSpeaker('owner')}>{tx('Dukaandaar')}</button>
          <button type="button" data-voice="es-tap-customer" aria-pressed={nextTap === 'customer'} className={`${tapCls} ${nextTap === 'customer' || unclear ? 'zb-btn-primary' : ''}`} onClick={() => tapSpeaker('customer')}>{tx('Grahak')}</button>
        </div>
      )}
      {unclear && (
        <div className="rounded-lg border border-amber-900/60 p-2 text-sm text-amber-200" data-testid="es-who-said">
          <div>{tx('Yeh kisne kaha? Dukaandaar ya Grahak dabaiye.')}</div>
          <div className="mt-1 text-zinc-300">{unclear}</div>
        </div>
      )}
      {warning && (
        <div className="rounded-lg border border-red-900/60 p-2 text-sm text-red-200" data-testid="es-number-warning">
          <div>{tx('Anuvaad mein number badla; yeh anuvaad nahi bola gaya.')}</div>
          <div className="mt-1 text-zinc-300">{warning.text}</div>
          {warning.check && warning.check.missing.length > 0 && <div className="text-xs text-zinc-400">{tx('Gayab number')}: {warning.check.missing.join(', ')}</div>}
          {warning.check && warning.check.extra.length > 0 && <div className="text-xs text-zinc-400">{tx('Zyada number')}: {warning.check.extra.join(', ')}</div>}
        </div>
      )}
      {question && (
        <div className="rounded-lg border border-[#333] p-2 text-sm" data-testid="es-question" data-party={question.party}>
          <span className="text-zinc-500">{tx('Sawaal')} · {question.party === 'owner' ? tx('Dukaandaar') : tx('Grahak')}: </span>
          <span className="text-zinc-100">{question.text_owner}</span>
          {question.text_customer && <div className="mt-1 text-zinc-400" data-lang-native>{question.text_customer}</div>}
        </div>
      )}

      {!active && !turns.length ? (
        <Empty testid="es-empty">{tx('Interpreter band hai. "interpreter shuru karo" boliye, ya grahak ki bhasha chunkar shuru dabaiye.')}</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <section data-testid="es-col-owner">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">{tx('Dukaandaar')} · {owner.toUpperCase()}</h3>
            {ownerTurns.length ? <ol className="space-y-2">{ownerTurns.map(turnRow)}</ol> : <p className="text-xs text-zinc-500">{tx('Abhi koi baat nahi hui.')}</p>}
          </section>
          <section data-testid="es-col-customer">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">{tx('Grahak')} · {customer ? customer.toUpperCase() : '?'}</h3>
            {customerTurns.length ? <ol className="space-y-2">{customerTurns.map(turnRow)}</ol> : <p className="text-xs text-zinc-500">{tx('Abhi koi baat nahi hui.')}</p>}
          </section>
        </div>
      )}

      {deal && (
        <section className="rounded-xl border border-[#2F2F2F] p-3" data-testid="es-deal-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-zinc-100">{tx('Sauda')} · {deal.customerName} · {rupees(deal.total)}</div>
            <div className="flex flex-wrap gap-2">
              <span data-testid="es-owner-status" data-status={deal.ownerStatus}><Chip tone={tone(deal.ownerStatus)}>{statusText.owner[deal.ownerStatus]}</Chip></span>
              <span data-testid="es-customer-status" data-status={deal.customerStatus}><Chip tone={tone(deal.customerStatus)}>{statusText.customer[deal.customerStatus]}</Chip></span>
            </div>
          </div>
          <div className="mt-2 grid gap-2 md:grid-cols-2 text-sm">
            <div>
              <div className="text-xs text-zinc-500">{tx('Dukaandaar ka read-back')}</div>
              <p className="text-zinc-200" data-testid="es-readback-owner">{deal.ownerReadback}</p>
            </div>
            <div>
              <div className="text-xs text-zinc-500">{tx('Grahak ka read-back')}</div>
              <p className="text-zinc-200" data-testid="es-readback-customer" data-lang-native>{deal.customerReadback}</p>
            </div>
          </div>
          {deal.customerStatus === 'pending' && deal.ownerStatus !== 'dropped' && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" data-voice="es-customer-yes" className={tapCls} onClick={() => tapCustomer(true)}>{tx('Grahak ne haan kaha')}</button>
              <button type="button" data-voice="es-customer-no" className={tapCls} onClick={() => tapCustomer(false)}>{tx('Grahak ne nahi kaha')}</button>
            </div>
          )}
        </section>
      )}

      {recent && recent.items.length > 0 && (
        <section data-testid="es-recent">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400">{tx('Haal ke saude')}</h3>
          <div className="zb-table-wrap">
            <table className="zb-table">
              <tbody>
                {recent.items.slice(0, 8).map((r) => (
                  <tr key={r.id} data-testid="es-recent-row" data-status={r.status}>
                    <td className="text-zinc-200">{r.customer_name}</td>
                    <td className="font-mono text-xs uppercase text-zinc-400">{r.customer_lang}</td>
                    <td className="zb-num text-white">{rupees(r.total_amount)}</td>
                    <td><Chip tone={tone(r.status === 'proposed' ? 'pending' : r.status)}>{r.status === 'saved' ? tx('Save hua') : r.status === 'dropped' ? tx('Save nahi hua') : tx('Haan ka intezaar')}</Chip></td>
                    <td><Chip tone={tone(r.customer_status)}>{statusText.customer[(r.customer_status as 'pending' | 'confirmed' | 'declined')] || r.customer_status}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
