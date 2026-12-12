// client/modules/Anuvaad.tsx — live translator between the owner and a customer.
// The App's voice session hears each turn and hands the text here (ANUVAAD_HEARD_EVENT) instead
// of treating it as a command. Gemini translates on the server; code checks amounts and dates.
// Nothing is stored. Without a Gemini key it says so plainly and translates nothing.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tx, ANUVAAD_LOCALE, type AnuvaadLang, type AnuvaadCheck } from '@zubaan/shared';
import { Speaker } from '../voice/speaker.js';
import { PageHead, Metrics, Empty, Chip } from '../ui/Page';

/** Module -> App: { active, listenLang } — App points the recognizer at listenLang. */
export const ANUVAAD_EVENT = 'zubaan:anuvaad';
/** App -> module: { text } — one finished utterance while Anuvaad is active. */
export const ANUVAAD_HEARD_EVENT = 'zubaan:anuvaad-heard';

type Side = 'mine' | 'theirs';
interface Turn {
  id: number;
  side: Side;
  from: AnuvaadLang;
  to: AnuvaadLang;
  said: string;
  translation?: string;
  check?: AnuvaadCheck;
  errorText?: string;
}

const LANG_NAME: Record<AnuvaadLang, string> = { hi: 'हिन्दी', en: 'English', kn: 'ಕನ್ನಡ', mr: 'मराठी' };

function errorText(code: string): string {
  if (code === 'ANUVAAD_OFFLINE') return tx('Anuvaad ke liye Gemini chahiye; server par Gemini key nahi hai. Kuch anuvaad nahi hua.');
  if (code === 'ANUVAAD_RATE_LIMIT') return tx('Gemini vyast hai. Kuch second ruk kar dobara boliye.');
  return tx('Gemini se anuvaad nahi mila. Dobara boliye.');
}

export const Anuvaad: React.FC<{ language?: string }> = ({ language }) => {
  const owner = String(language || 'hi').slice(0, 2) as AnuvaadLang;
  const [mine, setMine] = useState<AnuvaadLang>(['hi', 'en', 'kn', 'mr'].includes(owner) ? owner : 'hi');
  const [theirs, setTheirs] = useState<AnuvaadLang>(owner === 'en' ? 'hi' : 'en');
  const [active, setActive] = useState(false);
  const [turn, setTurn] = useState<Side>('mine');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [noVoice, setNoVoice] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const state = useRef({ active, turn, mine, theirs, busy });
  state.current = { active, turn, mine, theirs, busy };
  const nextId = useRef(1);

  const announce = useCallback((on: boolean, lang?: AnuvaadLang) => {
    window.dispatchEvent(new CustomEvent(ANUVAAD_EVENT, { detail: { active: on, listenLang: lang ? ANUVAAD_LOCALE[lang] : null } }));
  }, []);

  const langOf = (side: Side) => (side === 'mine' ? state.current.mine : state.current.theirs);

  const start = () => {
    setActive(true);
    setTurn('mine');
    announce(true, state.current.mine);
  };
  const stop = () => {
    setActive(false);
    announce(false);
  };
  const switchTurn = () => {
    const next: Side = state.current.turn === 'mine' ? 'theirs' : 'mine';
    setTurn(next);
    if (state.current.active) announce(true, langOf(next));
  };
  const pick = (side: Side, l: AnuvaadLang) => {
    if (side === 'mine') {
      if (l === state.current.theirs) setTheirs(state.current.mine);
      setMine(l);
    } else {
      if (l === state.current.mine) setMine(state.current.theirs);
      setTheirs(l);
    }
    if (state.current.active && state.current.turn === side) announce(true, l);
  };

  // Leaving the screen ends Anuvaad: the App's recognizer goes back to the owner's language.
  useEffect(() => () => announce(false), [announce]);

  useEffect(() => {
    const onHeard = async (e: Event) => {
      const text = String((e as CustomEvent).detail?.text || '').trim();
      const s = state.current;
      if (!text || !s.active || s.busy) return;
      const side = s.turn;
      const from = side === 'mine' ? s.mine : s.theirs;
      const to = side === 'mine' ? s.theirs : s.mine;
      const id = nextId.current++;
      setTurns((t) => [...t, { id, side, from, to, said: text }]);
      setBusy(true);
      try {
        const res = await fetch('/api/anuvaad', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, from, to }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setTurns((t) => t.map((x) => (x.id === id ? { ...x, errorText: errorText(data.error) } : x)));
          return; // same person speaks again
        }
        setTurns((t) => t.map((x) => (x.id === id ? { ...x, translation: data.translation, check: data.check } : x)));
        // Speak the translation in the other person's language — never in another language.
        const spk = new Speaker(ANUVAAD_LOCALE[to]);
        spk.setCallbacks(undefined, undefined, (lang) => setNoVoice(lang));
        await spk.speak(data.translation);
        // Their turn now
        const next: Side = side === 'mine' ? 'theirs' : 'mine';
        setTurn(next);
        if (state.current.active) announce(true, next === 'mine' ? state.current.mine : state.current.theirs);
      } catch {
        setTurns((t) => t.map((x) => (x.id === id ? { ...x, errorText: errorText('ANUVAAD_UPSTREAM') } : x)));
      } finally {
        setBusy(false);
      }
    };
    window.addEventListener(ANUVAAD_HEARD_EVENT, onHeard);
    return () => window.removeEventListener(ANUVAAD_HEARD_EVENT, onHeard);
  }, [announce]);

  const matched = turns.filter((t) => t.check && t.check.numbers.length > 0 && t.check.ok).length;
  const missing = turns.filter((t) => t.check && !t.check.ok).length;
  const playAgain = async (t: Turn) => {
    if (!t.translation) return;
    const spk = new Speaker(ANUVAAD_LOCALE[t.to]);
    spk.setCallbacks(undefined, undefined, (lang) => setNoVoice(lang));
    await spk.speak(t.translation);
  };
  const copy = async (t: Turn) => {
    if (!t.translation) return;
    try { await navigator.clipboard.writeText(t.translation); setCopied(t.id); setTimeout(() => setCopied(null), 1500); } catch { setCopied(-t.id); }
  };
  // literal ids (the voice-coverage audit reads them from the source)
  const langPicker = (side: Side, cur: AnuvaadLang) => side === 'mine' ? (
    <div className="zb-filters" role="tablist">
      <button type="button" role="tab" aria-selected={cur === 'hi'} onClick={() => pick('mine', 'hi')} data-voice="av-mine-hi" className="zb-filter">{LANG_NAME.hi}</button>
      <button type="button" role="tab" aria-selected={cur === 'en'} onClick={() => pick('mine', 'en')} data-voice="av-mine-en" className="zb-filter">{LANG_NAME.en}</button>
      <button type="button" role="tab" aria-selected={cur === 'kn'} onClick={() => pick('mine', 'kn')} data-voice="av-mine-kn" className="zb-filter">{LANG_NAME.kn}</button>
      <button type="button" role="tab" aria-selected={cur === 'mr'} onClick={() => pick('mine', 'mr')} data-voice="av-mine-mr" className="zb-filter">{LANG_NAME.mr}</button>
    </div>
  ) : (
    <div className="zb-filters" role="tablist">
      <button type="button" role="tab" aria-selected={cur === 'hi'} onClick={() => pick('theirs', 'hi')} data-voice="av-theirs-hi" className="zb-filter">{LANG_NAME.hi}</button>
      <button type="button" role="tab" aria-selected={cur === 'en'} onClick={() => pick('theirs', 'en')} data-voice="av-theirs-en" className="zb-filter">{LANG_NAME.en}</button>
      <button type="button" role="tab" aria-selected={cur === 'kn'} onClick={() => pick('theirs', 'kn')} data-voice="av-theirs-kn" className="zb-filter">{LANG_NAME.kn}</button>
      <button type="button" role="tab" aria-selected={cur === 'mr'} onClick={() => pick('theirs', 'mr')} data-voice="av-theirs-mr" className="zb-filter">{LANG_NAME.mr}</button>
    </div>
  );

  return (
    <div className="zb-page" data-testid="anuvaad">
      <PageHead title={tx('Anuvaad (Live Translator)')} sub={tx('Bola gaya text anuvaad ke liye Google Gemini ko jaata hai. Kuch save nahi hota.')}
        actions={<>
          {!active ? (
            <button type="button" onClick={start} data-voice="av-start" className="zb-btn zb-btn-primary">{tx('Shuru karo')}</button>
          ) : (
            <button type="button" onClick={stop} data-voice="av-stop" className="zb-btn">{tx('Band karo')}</button>
          )}
          <button type="button" onClick={switchTurn} data-voice="av-swap" className="zb-btn">{tx('Baari badlo')}</button>
        </>}
      />
      <Metrics testid="av-metrics" items={[
        { label: tx('Baatein'), value: turns.length },
        { label: tx('Rakam mili'), value: matched, tone: matched ? 'ok' : undefined },
        { label: tx('Rakam nahi mili'), value: missing, tone: missing ? 'bad' : undefined },
      ]} />

      {/* two panes: who speaks which language */}
      <div className="zb-panes">
        <section className={`zb-card ${active && turn === 'mine' ? 'zb-card-on' : ''}`} data-testid="av-pane-mine">
          <div className="flex items-center justify-between gap-2"><span className="text-[13px] text-zinc-400">{tx('Aap:')}</span>{active && turn === 'mine' && <Chip tone="ok">{tx('Ab boliye:')} {tx('Aap')}</Chip>}</div>
          {langPicker('mine', mine)}
        </section>
        <section className={`zb-card ${active && turn === 'theirs' ? 'zb-card-on' : ''}`} data-testid="av-pane-theirs">
          <div className="flex items-center justify-between gap-2"><span className="text-[13px] text-zinc-400">{tx('Grahak:')}</span>{active && turn === 'theirs' && <Chip tone="ok">{tx('Ab boliye:')} {tx('Grahak')}</Chip>}</div>
          {langPicker('theirs', theirs)}
        </section>
      </div>

      {active && (
        <p className="text-[13px] text-zinc-300" data-testid="av-turn" data-side={turn}>
          {tx('Ab boliye:')} <strong>{turn === 'mine' ? tx('Aap') : tx('Grahak')}</strong> ({LANG_NAME[turn === 'mine' ? mine : theirs]})
          {busy && <span className="ml-2 text-zinc-500">{tx('Anuvaad ho raha hai...')}</span>}
        </p>
      )}

      {noVoice && (
        <p className="zb-note" data-testid="av-no-voice">{tx('Is bhasha ki awaaz is device par nahi hai; anuvaad sirf screen par dikhega.')} ({noVoice})</p>
      )}

      {turns.length === 0 ? (
        <Empty testid="av-empty">{tx('Abhi koi baat nahi hui. "Shuru karo" dabayein ya boliye "anuvaad shuru karo".')}</Empty>
      ) : (
        <div className="flex flex-col gap-2">
          {turns.map((t) => (
            <div key={t.id} className="zb-panes" data-testid="av-row">
              <div className="zb-card">
                <div className="text-xs text-zinc-500">{t.side === 'mine' ? tx('Aap') : tx('Grahak')} · {LANG_NAME[t.from]}</div>
                <p className="text-[15px] text-white" data-testid="av-said">{t.said}</p>
              </div>
              <div className="zb-card">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-amber-300/80">{tx('anuvaad — check karein')} · {LANG_NAME[t.to]}</span>
                  {t.translation && (
                    <span className="flex gap-3">
                      <button type="button" onClick={() => void playAgain(t)} data-voice="av-play" className="zb-link text-[13px]">{tx('Phir sunao')}</button>
                      <button type="button" onClick={() => void copy(t)} data-voice="av-copy" className="zb-link text-[13px]">{copied === t.id ? tx('Copy ho gaya') : tx('Copy karo')}</button>
                    </span>
                  )}
                </div>
                {t.errorText ? (
                  <p className="text-sm text-red-300" data-testid="av-error">{t.errorText}</p>
                ) : t.translation ? (
                  <>
                    <p className="text-[15px] text-white" data-testid="av-translation">{t.translation}</p>
                    {t.check && t.check.numbers.length > 0 && (
                      t.check.ok ? (
                        <p className="text-xs text-emerald-400" data-testid="av-check-ok">{tx('✓ Rakam anuvaad mein hai')}: {t.check.numbers.join(', ')}</p>
                      ) : (
                        <p className="text-xs text-amber-300" data-testid="av-check-warn">{tx('Yeh rakam anuvaad mein nahi mili:')} {t.check.missingNumbers.join(', ')}</p>
                      )
                    )}
                    {t.check && t.check.dates.length > 0 && (
                      <p className="text-xs text-zinc-400" data-testid="av-dates">{tx('Tareekh (code ne samjhi):')} {t.check.dates.join(', ')}</p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-zinc-500">{tx('Anuvaad ho raha hai...')}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
