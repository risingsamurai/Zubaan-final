// client/modules/SignSpeak.tsx — Sign Speak: the owner shows numbers and simple signs to the camera (the laptop webcam
// works); hand tracking runs in the browser (MediaPipe, no upload) and code turns the 21 points of each hand into a
// sign. Fingers 0–5 on one hand, two hands add up to 6–9; thumb up = "yes", thumb down = "no", little finger = delete,
// thumb + little finger = say the amount. The phone says it aloud in the customer's language.
// These are simple counting signs, not full Indian Sign Language.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { classifyHands, SignComposer, SIGN_PHRASES, SIGN_WORDS, type SignLang, type HandSign, type Lm } from '@zubaan/shared';
import { PageHead } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { openCamera, stopCamera, attachVideo } from '../voice/camera';
import { loadHands, frameLoop } from '../voice/vision';
import { pick, appLang2, useAccess, setAccess, deviceSay, BCP } from '../voice/accessState';

export const SIGN_SPEAK_EVENT = 'zubaan:sign-speak';
const LANGS: Array<[SignLang, string]> = [['hi', 'हिंदी'], ['en', 'English'], ['kn', 'ಕನ್ನಡ'], ['mr', 'मराठी']];
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const signText = (s: HandSign, L: 'en' | 'hi') => s.kind === 'digit' ? String(s.n) : s.kind === 'yes' ? pick('yes', 'haan') : s.kind === 'no' ? pick('no', 'nahi') : s.kind === 'delete' ? pick('delete', 'mitao') : s.kind === 'switch' ? pick('say it', 'bolo') : (L === 'en' ? '–' : '–');

export const SignSpeak: React.FC = () => {
  const L = appLang2();
  const access = useAccess();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(false);
  const [cam, setCam] = useState<'off' | 'loading' | 'on'>('off');
  const [problem, setProblem] = useState('');
  const [lang, setLang] = useState<SignLang>('hi');
  const [num, setNum] = useState('');
  const [seen, setSeen] = useState<HandSign>({ kind: 'none' });
  const [hold, setHold] = useState(0);
  const [said, setSaid] = useState('');
  const numRef = useRef(''); numRef.current = num;
  const langRef = useRef(lang); langRef.current = lang;

  const speakOut = useCallback(async (text: string) => { setSaid(text); await deviceSay(text, BCP[langRef.current] || 'hi-IN'); }, []);
  const sayAmount = useCallback(() => {
    const n = numRef.current; if (!n) return;
    void speakOut(SIGN_WORDS[langRef.current].rupees(Number(n).toLocaleString('en-IN')));
    setNum('');
  }, [speakOut]);

  const stop = useCallback(() => { alive.current = false; stopCamera(stream.current); stream.current = null; setCam('off'); setSeen({ kind: 'none' }); setHold(0); }, []);
  const start = useCallback(async () => {
    if (alive.current) return;
    setProblem(''); setCam('loading');
    const [cr, hands] = await Promise.all([openCamera('user', 640), loadHands().catch(() => null)]);
    if (!cr.stream) { setCam('off'); setProblem(cr.problem || ''); return; }
    if (!hands) { stopCamera(cr.stream); setCam('off'); setProblem(pick('Hand tracking could not load. Reload the page and try again.', 'Haath pehchanne wala hissa load nahi hua. Page reload karke phir try kijiye.')); return; }
    stream.current = cr.stream; setCam('on');
    await new Promise((r) => requestAnimationFrame(r));
    const v = video.current; if (!v) return;
    await attachVideo(v, cr.stream);
    const composer = new SignComposer(650, 350);
    alive.current = true;
    let lastVideoTime = -1;
    frameLoop((t) => {
      if (!v.videoWidth || v.currentTime === lastVideoTime) return;
      lastVideoTime = v.currentTime;
      const res = hands.detectForVideo(v, t);
      const lms = (res.landmarks || []) as Lm[][];
      const sign = classifyHands(lms);
      draw(canvas.current, v, lms);
      setSeen((p) => (p.kind === sign.kind && (p as any).n === (sign as any).n ? p : sign));
      setHold(composer.progress(t));
      const ev = composer.update(sign, t);
      if (!ev) return;
      if (navigator.vibrate) navigator.vibrate(40);
      if (ev.kind === 'digit') setNum((n) => (n.length >= 7 ? n : n === '0' ? String(ev.n) : n + String(ev.n)));
      else if (ev.kind === 'delete') setNum((n) => n.slice(0, -1));
      else if (ev.kind === 'yes') void speakOut(SIGN_WORDS[langRef.current].yes);
      else if (ev.kind === 'no') void speakOut(SIGN_WORDS[langRef.current].no);
      else if (ev.kind === 'switch') sayAmount();
    }, () => alive.current, 24);
  }, [speakOut, sayAmount]);
  useEffect(() => () => { alive.current = false; stopCamera(stream.current); }, []);
  // voice: "Sign Speak chalu karo" opens this page and starts the camera
  useEffect(() => {
    const go = () => { void start(); };
    window.addEventListener(SIGN_SPEAK_EVENT, go);
    return () => window.removeEventListener(SIGN_SPEAK_EVENT, go);
  }, [start]);

  return (
    <div className="zb-page ss-page" data-voice="sign-speak-screen" data-testid="sign-speak">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="hand" size={20} />Sign Speak</span>}
        sub={pick('Show numbers and signs with your hand; the phone says them in the customer\'s language. Tracking runs on this device: no video leaves it.', 'Haath se number aur ishaare dikhaiye; phone grahak ki bhasha mein bolta hai. Pehchaan isi device par: video kahin nahi jaata.')}
        actions={<>
          <select data-voice="ss-lang" data-testid="ss-lang" className="sc-input" value={lang} onChange={(e) => setLang(e.target.value as SignLang)} aria-label={pick('Speak in language', 'Kis bhasha mein bolein')}>
            {LANGS.map(([l, n]) => <option key={l} value={l}>{n}</option>)}
          </select>
          <button type="button" className={`zb-btn ${access.signspeak ? 'zb-btn-primary' : ''}`} data-voice="ss-mode" data-testid="ss-mode" aria-pressed={access.signspeak} onClick={() => setAccess('signspeak', !access.signspeak)}>
            {access.signspeak ? pick('Sign Speak: on', 'Sign Speak: chalu') : pick('Turn Sign Speak on', 'Sign Speak chalu karo')}
          </button>
        </>}
      />
      <div className="ss-grid">
        <section className="zb-card ss-cam">
          <div className="ss-video">
            <video ref={video} muted playsInline className="ss-video-el" data-testid="ss-video" />
            <canvas ref={canvas} className="ss-canvas" aria-hidden="true" />
            {cam !== 'on' && <div className="bf-video-off"><Icon name="hand" size={44} /><span>{cam === 'loading' ? pick('Starting the camera and hand tracking…', 'Camera aur haath ki pehchaan chalu ho rahi hai…') : pick('Camera off', 'Camera band')}</span></div>}
            {cam === 'on' && (
              <div className="ss-seen" data-testid="ss-seen" data-sign={seen.kind}>
                <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="5" /><circle cx="32" cy="32" r="28" fill="none" stroke="#2dd4bf" strokeWidth="5" strokeDasharray={`${(hold * 176).toFixed(1)} 176`} transform="rotate(-90 32 32)" /></svg>
                <b>{signText(seen, L)}</b>
              </div>
            )}
          </div>
          <div className="zb-actions">
            <button type="button" className={`zb-btn ${cam === 'on' ? '' : 'zb-btn-primary'}`} data-voice="ss-camera" data-testid="ss-camera" onClick={() => (cam === 'on' ? stop() : void start())} disabled={cam === 'loading'}>
              <Icon name="camera" size={14} className="mr-1 inline" />{cam === 'on' ? pick('Stop camera', 'Camera band') : pick('Start the hand camera', 'Haath ka camera chalu')}
            </button>
          </div>
          {problem && <p className="zb-note" data-testid="ss-problem">{problem}</p>}
        </section>
        <section className="zb-card ss-out">
          <p className="ss-amount" data-testid="ss-amount">₹{num ? Number(num).toLocaleString('en-IN') : '0'}</p>
          <div className="zb-actions">
            <button type="button" className="zb-btn zb-btn-primary" data-voice="ss-speak" data-testid="ss-speak" disabled={!num} onClick={sayAmount}><Icon name="volume" size={14} className="mr-1 inline" />{pick('Say the amount', 'Rakam bolo')}</button>
            <button type="button" className="zb-btn" data-voice="ss-clear" data-testid="ss-clear" onClick={() => setNum('')}>{pick('Clear', 'Saaf karo')}</button>
            <button type="button" className="zb-btn" data-voice="ss-word" data-testid="ss-yes" onClick={() => void speakOut(SIGN_WORDS[lang].yes)}>{SIGN_WORDS[L].yes.replace(/[।.!]+$/, '')}{lang !== L && <small data-lang-native> · {SIGN_WORDS[lang].yes.replace(/[।.!]+$/, '')}</small>}</button>
            <button type="button" className="zb-btn" data-voice="ss-word" data-testid="ss-no" onClick={() => void speakOut(SIGN_WORDS[lang].no)}>{SIGN_WORDS[L].no.replace(/[।.!]+$/, '')}{lang !== L && <small data-lang-native> · {SIGN_WORDS[lang].no.replace(/[।.!]+$/, '')}</small>}</button>
          </div>
          {said && <p className="ss-said" data-testid="ss-said"><Icon name="volume" size={16} /> {said}</p>}
          <div className="ss-phrases">
            {SIGN_PHRASES[lang].map((p, i) => <button key={i} type="button" className="zb-filter" data-voice="ss-phrase" data-testid="ss-phrase" onClick={() => void speakOut(p)}>{(SIGN_PHRASES[L] || SIGN_PHRASES.en)[i]}</button>)}
          </div>
          <h3 className="zb-section">{pick('Signs', 'Ishaare')}</h3>
          <ul className="ss-guide">
            <li><HandGlyph up={[0, 1, 1, 0, 0]} /><span>{pick('1–5: that many fingers', '1–5: utni ungliyaan')}</span></li>
            <li><HandGlyph up={[1, 1, 1, 1, 1]} /><HandGlyph up={[0, 1, 1, 0, 0]} /><span>{pick('6–9: two hands add up (5 + 2 = 7)', '6–9: dono haath jodkar (5 + 2 = 7)')}</span></li>
            <li><HandGlyph up={[0, 0, 0, 0, 0]} /><span>{pick('0: a fist', '0: band mutthi')}</span></li>
            <li><HandGlyph up={[1, 0, 0, 0, 0]} /><span>{pick('Thumb up: yes · thumb down: no', 'Angootha upar: haan · neeche: nahi')}</span></li>
            <li><HandGlyph up={[0, 0, 0, 0, 1]} /><span>{pick('Little finger: delete a digit', 'Chhoti ungli: ek ank mitao')}</span></li>
            <li><HandGlyph up={[1, 0, 0, 0, 1]} /><span>{pick('Thumb + little finger: say the amount', 'Angootha + chhoti ungli: rakam bolo')}</span></li>
          </ul>
          <p className="zb-sub">{pick('Hold each sign still for a moment; lower the hand between two same digits. Simple counting signs, not full Indian Sign Language.', 'Har ishaara pal bhar rokiye; ek jaise do ank ke beech haath neeche kijiye. Yeh simple ginti ke ishaare hain, poori Indian Sign Language nahi.')}</p>
        </section>
      </div>
    </div>
  );
};

/** a small palm with the raised fingers drawn long: [thumb, index, middle, ring, little] */
const HandGlyph: React.FC<{ up: number[] }> = ({ up }) => (
  <svg width="34" height="40" viewBox="0 0 34 40" aria-hidden="true" className="ss-glyph">
    <rect x="8" y="20" width="20" height="16" rx="5" fill="rgba(45,212,191,.18)" stroke="#5eead4" strokeWidth="1.5" />
    {[0, 1, 2, 3].map((i) => <rect key={i} x={9 + i * 5} y={up[i + 1] ? 4 : 15} width="4" height={up[i + 1] ? 18 : 7} rx="2" fill={up[i + 1] ? '#5eead4' : 'rgba(94,234,212,.35)'} />)}
    <rect x="1" y={up[0] ? 16 : 24} width="9" height="4" rx="2" transform={up[0] ? 'rotate(-35 6 18)' : ''} fill={up[0] ? '#5eead4' : 'rgba(94,234,212,.35)'} />
  </svg>
);

function draw(c: HTMLCanvasElement | null, v: HTMLVideoElement, hands: Lm[][]) {
  if (!c) return;
  const w = v.clientWidth, h = v.clientHeight;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d'); if (!g) return;
  g.clearRect(0, 0, w, h);
  // the video is mirrored with CSS; mirror the points the same way, and map object-fit: cover
  const vw = v.videoWidth || w, vh = v.videoHeight || h; const k = Math.max(w / vw, h / vh); const ox = (w - vw * k) / 2, oy = (h - vh * k) / 2;
  const P = (p: Lm) => [w - (p.x * vw * k + ox), p.y * vh * k + oy];
  for (const lm of hands) {
    g.strokeStyle = 'rgba(45,212,191,.9)'; g.lineWidth = 3; g.lineCap = 'round';
    for (const [a, b] of BONES) { const [x1, y1] = P(lm[a]); const [x2, y2] = P(lm[b]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    g.fillStyle = '#f0fdfa';
    for (const p of lm) { const [x, y] = P(p); g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill(); }
  }
}
