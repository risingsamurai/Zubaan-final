// client/modules/Galla.tsx — Galla Milan: count the cash by voice, compare with the day's records, explain a gap.
// Counting and arithmetic run on the phone (shared/denominations.ts); the server compares with the same
// receipts as Daily Hisaab. No AI. Writes (expense, withdrawal, morning float, corrections) need "haan".
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  parseCashCount, applyCountOps, countsTotal, emptyCounts, detectGallaCommand, gallaText, rupeesText, explanationLine, NOTES, SPEAK_MAX, tx,
  type CashCounts, type CountOp, type Explanation, type ExpectedBreakdown, type GallaKey,
} from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics } from '../ui/Page';

export interface GallaReply { say: string; proposal?: any }
export const gallaController: { handle: ((text: string) => Promise<GallaReply | null>) | null; busy: () => boolean } = { handle: null, busy: () => false };

type Stage = 'idle' | 'counting' | 'review' | 'closed';
interface Today { day: string; opening: { amount: number; source: string }; breakdown: ExpectedBreakdown; entries: Array<{ id: number; kind: string; amount: number; note: string | null }>; closing: { counted: number; expected: number; gap: number; status: string } | null }
interface Check { counted: number; gap: number; expected: number; breakdown: ExpectedBreakdown; explanations: Explanation[] }
type Pending = { kind: 'entry'; entry: { kind: 'expense' | 'withdrawal' | 'opening'; amount: number; note: string } } | { kind: 'fix'; explanation: Explanation };

const post = async (url: string, body: unknown) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) as any };
};

export const Galla: React.FC<{ language: string }> = ({ language }) => {
  const L = language;
  const [stage, setStageState] = useState<Stage>('idle');
  const [counts, setCountsState] = useState<CashCounts>(emptyCounts());
  const [today, setToday] = useState<Today | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [showExpected, setShowExpected] = useState(false);
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [lastLine, setLastLine] = useState('');
  const stageRef = useRef<Stage>('idle');
  const countsRef = useRef<CashCounts>(emptyCounts());
  const pendingRef = useRef<Pending | null>(null);
  const checkRef = useRef<Check | null>(null);
  const langRef = useRef(L);
  langRef.current = L;
  const setStage = (s: Stage) => { stageRef.current = s; setStageState(s); };
  const setCounts = (c: CashCounts) => { countsRef.current = c; setCountsState(c); };
  const setPending = (p: Pending | null) => { pendingRef.current = p; setPendingState(p); };
  const setCheckBoth = (c: Check | null) => { checkRef.current = c; setCheck(c); };

  const refresh = useCallback(async () => {
    try { setToday(await (await fetch('/api/galla/today')).json()); } catch { /* offline: counting still works */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useDataChanged(refresh);

  const T = (k: GallaKey, v: Record<string, string | number> = {}) => gallaText(langRef.current, k, v);
  const total = () => rupeesText(countsTotal(countsRef.current));

  const opLine = (ops: CountOp[]): string => {
    const o = ops[ops.length - 1];
    if (!o) return T('unclear');
    if (o.op === 'reset') return T('reset');
    if (o.op === 'chillar') return T('chillarAdded', { amount: rupeesText(countsRef.current.chillar), total: total() });
    if (o.op === 'remove') return T('removed', { denom: o.denom === 'chillar' ? 'chillar' : o.denom, total: total() });
    if (o.op === 'recount') return T('recount', { denom: o.denom === 'chillar' ? 'chillar' : o.denom, total: total() });
    const n = countsRef.current.notes[o.denom] || 0;
    return T('added', { denom: o.denom, count: n, sub: rupeesText(o.denom * n), total: total() });
  };

  const runCheck = async (): Promise<string> => {
    const { ok, j } = await post('/api/galla/check', { counts: countsRef.current });
    if (!ok) return `${j.message || j.error} ${j.next_step || ''}`.trim();
    setCheckBoth(j);
    setStage('review');
    setShowExpected(true);
    const v = { gap: rupeesText(Math.abs(j.gap)), counted: rupeesText(j.counted), expected: rupeesText(j.expected) };
    const unknown = j.breakdown.unknown_count ? ` ${T('unknownModes', { n: j.breakdown.unknown_count })}` : '';
    if (j.gap === 0) {
      const c = await post('/api/galla/close', { counts: countsRef.current, as_is: false });
      setStage('closed');
      void refresh();
      return `${T('matched', v)} ${c.ok ? T('closedMatched') : ''}`.trim();
    }
    const sign = j.gap < 0 ? 'short' : 'extra';
    const reasons = (j.explanations as Explanation[]).slice(0, SPEAK_MAX).map((e, i) => `${i + 1}. ${explanationLine(langRef.current, e, sign)}`).join(' ');
    return `${T(sign, v)}${unknown} ${reasons}`.trim();
  };

  const handle = useCallback(async (text: string): Promise<GallaReply | null> => {
    const said = text.trim();
    const p = pendingRef.current;
    if (p && (said === 'haan' || said === 'nahi')) {
      setPending(null);
      if (said === 'nahi') return { say: T('notSaved') };
      if (p.kind === 'entry') {
        const { ok, j } = await post('/api/galla/entry', p.entry);
        void refresh();
        if (!ok) return { say: `${j.message} ${j.next_step || ''}`.trim() };
        return { say: stageRef.current === 'review' ? `${T('savedEntry')} ${await runCheck()}` : T('savedEntry') };
      }
      const { ok, j } = await post('/api/galla/fix', { fix: p.explanation.fix });
      if (!ok) return { say: `${j.message} ${j.next_step || ''}`.trim() };
      return { say: `${T('fixDone')} ${await runCheck()}` };
    }
    const cmd = detectGallaCommand(said);
    if (cmd?.kind === 'start') {
      setCounts(emptyCounts()); setCheckBoth(null); setShowExpected(false); setPending(null); setStage('counting');
      void refresh();
      return { say: `${T('started')} ${T('offline')}` };
    }
    if (cmd?.kind === 'expense' || cmd?.kind === 'withdrawal' || cmd?.kind === 'opening') {
      const entry = { kind: cmd.kind, amount: cmd.amount, note: cmd.kind === 'opening' ? '' : cmd.note };
      setPending({ kind: 'entry', entry });
      const key: GallaKey = cmd.kind === 'expense' ? 'confirmExpense' : cmd.kind === 'withdrawal' ? 'confirmWithdrawal' : 'confirmOpening';
      return { say: T(key, { amount: rupeesText(cmd.amount), note: entry.note || '' }).replace(/^\s+/, '') };
    }
    if (cmd?.kind === 'show_expected') {
      setShowExpected(true);
      let exp = checkRef.current?.expected;
      if (exp == null) {
        try { const t = await (await fetch('/api/galla/today')).json(); setToday(t); exp = t.breakdown.expected; } catch { return { say: T('unclear') }; }
      }
      return { say: T('expectedIs', { expected: rupeesText(exp ?? 0) }) };
    }
    if (cmd?.kind === 'cancel') {
      setCounts(emptyCounts()); setCheckBoth(null); setPending(null); setStage('idle');
      return { say: T('cancelled') };
    }
    if (stageRef.current === 'idle' && !cmd) return null;
    if (cmd?.kind === 'done') {
      if (!countsTotal(countsRef.current)) return { say: T('nothingCounted') };
      return { say: await runCheck() };
    }
    if (cmd?.kind === 'close_as_is') {
      if (!checkRef.current) await runCheck();
      const { ok, j } = await post('/api/galla/close', { counts: countsRef.current, as_is: true });
      if (!ok) return { say: `${j.message} ${j.next_step || ''}`.trim() };
      setStage('closed');
      void refresh();
      return { say: j.gap === 0 ? T('closedMatched') : T('closedAsIs', { gap: rupeesText(j.gap) }) };
    }
    if (cmd?.kind === 'fix') {
      const e = checkRef.current?.explanations[cmd.index];
      if (!e) return { say: T('noSuchFix') };
      if (e.fix.kind === 'add_expense') return { say: T('expenseHint') };
      if (e.fix.kind === 'record_payment') return { say: T('recordPaymentHint', { who: e.fix.customer || 'Customer', amount: e.fix.amount }) };
      setPending({ kind: 'fix', explanation: e });
      return { say: T('confirmFix', { line: explanationLine(langRef.current, e, (checkRef.current?.gap || 0) < 0 ? 'short' : 'extra') }) };
    }
    if (stageRef.current === 'counting' || stageRef.current === 'review') {
      const r = parseCashCount(said);
      if (!r.ok) {
        const v = { denom: r.denom ?? '', value: r.value ?? '' };
        const key: GallaKey = r.error === 'fraction' ? 'fraction' : r.error === 'not_a_note' ? 'notANote' : r.error === 'need_count' ? 'needCount' : r.error === 'too_many' ? 'tooMany' : 'unclear';
        return { say: T(key, v) };
      }
      if (!r.ops.length) return { say: T('unclear') };
      setCounts(applyCountOps(countsRef.current, r.ops));
      if (stageRef.current === 'review') { setStage('counting'); setCheckBoth(null); setShowExpected(false); }
      return { say: opLine(r.ops) };
    }
    return null;
  }, [refresh]);

  useEffect(() => {
    gallaController.handle = handle;
    gallaController.busy = () => stageRef.current === 'counting' || stageRef.current === 'review' || pendingRef.current !== null;
    return () => { gallaController.handle = null; gallaController.busy = () => false; };
  }, [handle]);

  const tap = (text: string) => {
    void handle(text).then((r) => {
      if (!r) return;
      setLastLine(r.say);
      window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail: r }));
    });
  };

  const b = check?.breakdown || today?.breakdown;
  const btn = 'zb-btn';
  const counted = countsTotal(counts);
  const sign = (check?.gap || 0) < 0 ? 'short' : 'extra';

  return (
    <div className="zb-page" data-testid="galla" data-stage={stage}>
      <PageHead title={gallaText(L, 'title')} sub={gallaText(L, 'offline')} actions={<>
        <button type="button" data-voice="galla-start" className={`${btn} zb-btn-primary`} onClick={() => tap('galla gino')}>{tx('Galla gino')}</button>
        {stage === 'counting' && <button type="button" data-voice="galla-done" className={btn} onClick={() => tap('ho gaya')}>{tx('Ho gaya')}</button>}
        <button type="button" data-voice="galla-expected" className={btn} onClick={() => tap('expected dikhao')}>{tx('Expected dikhao')}</button>
        {stage === 'review' && check && check.gap !== 0 && <button type="button" data-voice="galla-close" className={btn} onClick={() => tap('aise hi band karo')}>{tx('Aise hi band karo')}</button>}
        {(stage === 'counting' || stage === 'review') && <button type="button" data-voice="galla-cancel" className={btn} onClick={() => tap('ginti cancel')}>{tx('Ginti cancel')}</button>}
      </>} />

      <Metrics testid="galla-metrics" items={[
        { label: gallaText(L, 'counted'), value: <span data-testid="galla-total">{rupeesText(counted)}</span> },
        { label: gallaText(L, 'expected'), value: showExpected && b ? <span data-testid="galla-expected-value">{rupeesText(check?.expected ?? b.expected)}</span> : '—' },
        { label: gallaText(L, 'gap'), value: check ? <span data-testid="galla-gap">{rupeesText(check.gap)}</span> : '—', tone: check ? (check.gap === 0 ? 'ok' : 'wait') : undefined },
        { label: gallaText(L, 'receipts'), value: b ? rupeesText(b.receipts_all) : '—' },
      ]} />
      {!showExpected && stage === 'counting' && <p className="text-xs text-zinc-500">{gallaText(L, 'expectedHidden')}</p>}
      {lastLine && <p className="text-xs text-zinc-400">{lastLine}</p>}

      <div className="zb-table-wrap" style={{ maxWidth: "30rem" }} data-testid="galla-notes">
        <table className="zb-table">
          <tbody>
            {NOTES.map((d) => (
              <tr key={d} data-testid={`galla-note-${d}`}>
                <td className="text-gray-400">₹{d}</td>
                <td className="zb-num">× {counts.notes[d] || 0}</td>
                <td className="zb-num text-white">{rupeesText(d * (counts.notes[d] || 0))}</td>
              </tr>
            ))}
            <tr data-testid="galla-chillar">
              <td className="text-gray-400">{tx('Chillar')}</td>
              <td />
              <td className="zb-num text-white">{rupeesText(counts.chillar)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {pending && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-900/60 p-2 text-sm text-amber-200" data-testid="galla-pending">
          <span>"haan"?</span>
          <button type="button" data-voice="galla-yes" className={btn} onClick={() => tap('haan')}>{tx('Haan')}</button>
          <button type="button" data-voice="galla-no" className={btn} onClick={() => tap('nahi')}>{tx('Nahi')}</button>
        </div>
      )}

      {check && check.gap !== 0 && (
        <section data-testid="galla-explanations">
          <ol className="space-y-2">
            {check.explanations.map((e, i) => (
              <li key={`${e.code}-${i}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262626] p-2 text-sm" data-testid="galla-explanation" data-code={e.code}>
                <span className="text-zinc-200">{i + 1}. {explanationLine(L, e, sign)}</span>
                {(e.fix.kind === 'mode_set' || e.fix.kind === 'flag') && (
                  <button type="button" data-voice="galla-fix" className={btn} onClick={() => tap(['pehla', 'doosra', 'teesra'][i] ? `${['pehla', 'doosra', 'teesra'][i]} theek karo` : '')}>{tx('Theek karo')}</button>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {b && (
        <div className="grid grid-cols-2 gap-2 text-xs text-zinc-400 md:grid-cols-4" data-testid="galla-breakdown">
          <div>{gallaText(L, 'opening')}: <span className="text-zinc-200">{rupeesText(b.opening)}</span></div>
          <div>{gallaText(L, 'receipts')}: <span className="text-zinc-200">{rupeesText(b.receipts_all)}</span></div>
          <div>{gallaText(L, 'expenses')}: <span className="text-zinc-200">{rupeesText(b.expenses)}</span></div>
          <div>{gallaText(L, 'withdrawals')}: <span className="text-zinc-200">{rupeesText(b.withdrawals)}</span></div>
        </div>
      )}
      {today?.closing && (
        <div className="text-xs text-zinc-400" data-testid="galla-closing" data-status={today.closing.status}>
          {gallaText(L, 'hisaabRow', { counted: rupeesText(today.closing.counted), expected: rupeesText(today.closing.expected), gap: rupeesText(today.closing.gap) })}
        </div>
      )}
    </div>
  );
};
