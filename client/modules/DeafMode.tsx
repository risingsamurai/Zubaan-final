// client/modules/DeafMode.tsx — Deaf Mode's counter screen: what the customer says shows as very big captions (the
// browser's speech recognition, in the customer's language); what the owner types is said aloud in the customer's
// language (translated by Gemini when the languages differ; ready phrases need no network). A new caption flashes
// the screen and vibrates the phone. Nothing is recorded or stored: captions live only on this screen.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SIGN_PHRASES, type SignLang } from '@zubaan/shared';
import { PageHead } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { pick, appLang2, useAccess, setAccess, deviceSay, BCP } from '../voice/accessState';
import { alertPulse } from '../ui/AccessLayers';

const LANGS: Array<[SignLang, string]> = [['hi', 'हिंदी'], ['en', 'English'], ['kn', 'ಕನ್ನಡ'], ['mr', 'मराठी']];
interface Line { who: 'customer' | 'owner'; text: string; sub?: string; at: number }

export const DeafMode: React.FC = () => {
  const L = appLang2();
  const access = useAccess();
  const [lang, setLang] = useState<SignLang>('hi');
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [typed, setTyped] = useState('');
  const [size, setSize] = useState<'l' | 'xl'>('xl');
  const [flash, setFlash] = useState(true);
  const [problem, setProblem] = useState('');
  const rec = useRef<any>(null);
  const want = useRef(false);
  const flashRef = useRef(flash); flashRef.current = flash;

  const add = (l: Line) => setLines((ls) => [...ls, l].slice(-12));
  const stop = useCallback(() => { want.current = false; try { rec.current?.stop(); } catch { /* */ } rec.current = null; setListening(false); setInterim(''); }, []);
  const start = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { setProblem(pick('This browser cannot show live captions. Open it in Chrome or Edge.', 'Is browser mein live caption nahi hai. Chrome ya Edge mein kholiye.')); return; }
    setProblem('');
    const r = new SR();
    r.lang = BCP[lang] || 'hi-IN'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    let lastAlert = 0;
    r.onresult = (e: any) => {
      let fin = ''; let mid = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0]?.transcript || ''; if (e.results[i].isFinal) fin += t; else mid += t; }
      if (mid) { setInterim(mid); if (flashRef.current && Date.now() - lastAlert > 4000) { lastAlert = Date.now(); alertPulse('speech'); } }
      if (fin.trim()) { setInterim(''); add({ who: 'customer', text: fin.trim(), at: Date.now() }); }
    };
    r.onerror = (e: any) => {
      const code = String(e?.error || '');
      if (code === 'not-allowed' || code === 'service-not-allowed') { setProblem(pick('Microphone permission is needed for captions.', 'Caption ke liye mic ki ijaazat chahiye.')); want.current = false; }
      else if (code === 'audio-capture') { setProblem(pick('No microphone found.', 'Mic nahi mila.')); want.current = false; }
      else if (code === 'network') setProblem(pick('Captions need the internet in this browser.', 'Is browser mein caption ke liye internet chahiye.'));
    };
    r.onend = () => { if (want.current) { try { r.start(); } catch { setListening(false); } } else setListening(false); };
    try { r.start(); rec.current = r; want.current = true; setListening(true); } catch { setProblem(pick('The microphone is busy. Pause Zubaan\'s mic and try again.', 'Mic abhi vyast hai. Zubaan ka mic rokkar phir try kijiye.')); }
  }, [lang]);
  useEffect(() => () => { want.current = false; try { rec.current?.stop(); } catch { /* */ } }, []);
  // a new language: start again in it
  useEffect(() => { if (want.current) { stop(); setTimeout(start, 250); } }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const sayOut = async (text: string, ready?: string) => {
    const t = text.trim(); if (!t) return;
    let out = ready || t; let note = '';
    if (!ready) {
      const latin = /^[\x00-\x7F₹]+$/.test(t);
      const from: SignLang = latin ? (L === 'en' ? 'en' : 'hi') : /[ಀ-೿]/.test(t) ? 'kn' : 'hi';
      if (from !== lang) {
        try {
          const r = await fetch('/api/anuvaad', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t, from, to: lang }) });
          const j = await r.json();
          if (r.ok && j.translation) out = String(j.translation); else note = pick('Said as typed (translation needs the AI key).', 'Jaisa likha waisa bola (anuvaad ke liye AI key chahiye).');
        } catch { note = pick('Said as typed (no network).', 'Jaisa likha waisa bola (network nahi).'); }
      }
    }
    add({ who: 'owner', text: out, sub: out !== t ? t : note || undefined, at: Date.now() });
    const voiceLang = /^[\x00-\x7F₹]+$/.test(out) && lang !== 'en' && !ready ? 'en-IN' : BCP[lang] || 'hi-IN';
    await deviceSay(out, voiceLang);
  };

  const latest = [...lines].reverse().find((l) => l.who === 'customer');
  return (
    <div className="zb-page dm-page" data-voice="deaf-mode-screen" data-testid="deaf-mode">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="captions" size={20} />Deaf Mode</span>}
        sub={pick('The customer\'s words as very big captions; type your reply and the phone says it in their language. Alerts flash and vibrate.', 'Grahak ki baat bahut bade akshar mein; jawab likhiye, phone unki bhasha mein bolta hai. Alert chamakte aur kaanpte hain.')}
        actions={<>
          <select data-voice="dm-lang" data-testid="dm-lang" className="sc-input" value={lang} onChange={(e) => setLang(e.target.value as SignLang)} aria-label={pick('Customer\'s language', 'Grahak ki bhasha')}>
            {LANGS.map(([l, n]) => <option key={l} value={l}>{n}</option>)}
          </select>
          <button type="button" className={`zb-btn ${access.deaf ? 'zb-btn-primary' : ''}`} data-voice="dm-mode" data-testid="dm-mode" aria-pressed={access.deaf} onClick={() => setAccess('deaf', !access.deaf)}>
            {access.deaf ? pick('Deaf Mode: on', 'Deaf Mode: chalu') : pick('Turn Deaf Mode on', 'Deaf Mode chalu karo')}
          </button>
        </>}
      />
      <section className={`dm-stage dm-${size} ${listening ? 'dm-live' : ''}`} aria-live="polite" data-testid="dm-stage">
        <div className="dm-who"><span className={`dm-dot ${listening ? 'dm-dot-on' : ''}`} />{listening ? pick('Listening to the customer', 'Grahak ko sun rahi hoon') : pick('Captions off', 'Caption band')}</div>
        <p className="dm-caption" data-testid="dm-caption">{interim || latest?.text || pick('Tap "Show the customer\'s words", then let the customer speak.', '"Grahak ki baat dikhao" dabaiye, phir grahak ko bolne dijiye.')}</p>
      </section>
      {problem && <p className="zb-note" data-testid="dm-problem">{problem}</p>}
      <div className="zb-actions">
        <button type="button" className={`zb-btn ${listening ? '' : 'zb-btn-primary'}`} data-voice="dm-listen" data-testid="dm-listen" onClick={() => (listening ? stop() : start())}>
          <Icon name={listening ? 'pause' : 'ear'} size={14} className="mr-1 inline" />{listening ? pick('Stop captions', 'Caption roko') : pick('Show the customer\'s words', 'Grahak ki baat dikhao')}
        </button>
        <button type="button" className="zb-btn" data-voice="dm-size" data-testid="dm-size" onClick={() => setSize((s) => (s === 'xl' ? 'l' : 'xl'))}>{size === 'xl' ? 'A−' : 'A+'}</button>
        <button type="button" className={`zb-btn ${flash ? 'zb-btn-primary' : ''}`} data-voice="dm-flash" data-testid="dm-flash" aria-pressed={flash} onClick={() => { setFlash((f) => !f); if (!flash) alertPulse('test'); }}>
          <Icon name="zap" size={14} className="mr-1 inline" />{pick('Flash + vibrate', 'Chamak + kampan')}
        </button>
        {lines.length > 0 && <button type="button" className="zb-btn" data-voice="dm-clear" data-testid="dm-clear" onClick={() => { setLines([]); setInterim(''); }}>{pick('Clear', 'Saaf karo')}</button>}
      </div>

      <div className="dm-reply">
        <input data-voice="dm-type" data-testid="dm-type" className="sc-input dm-input" value={typed} onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { void sayOut(typed); setTyped(''); } }} placeholder={pick('Type your reply; the phone says it aloud', 'Jawab likhiye; phone bolkar sunayega')} aria-label={pick('Type your reply', 'Jawab likhiye')} />
        <button type="button" className="zb-btn zb-btn-primary" data-voice="dm-speak" data-testid="dm-speak" onClick={() => { void sayOut(typed); setTyped(''); }}><Icon name="volume" size={14} className="mr-1 inline" />{pick('Say it', 'Bolo')}</button>
      </div>
      <div className="dm-quick">
        {SIGN_PHRASES[lang].map((p, i) => (
          <button key={i} type="button" className="zb-filter dm-quick-btn" data-voice="dm-quick" data-testid="dm-quick" onClick={() => void sayOut(p, p)}>
            {(SIGN_PHRASES[L] || SIGN_PHRASES.en)[i]}{lang !== L && <small data-lang-native> · {p}</small>}
          </button>
        ))}
      </div>
      {lines.length > 0 && (
        <ol className="dm-log" data-testid="dm-log">
          {lines.map((l, i) => (
            <li key={i} className={`dm-line dm-line-${l.who}`}><span className="dm-line-who">{l.who === 'customer' ? pick('Customer', 'Grahak') : pick('You (spoken)', 'Aap (bola gaya)')}</span><span className="dm-line-text" data-lang-native>{l.text}</span>{l.sub && <small>{l.sub}</small>}</li>
          ))}
        </ol>
      )}
    </div>
  );
};
