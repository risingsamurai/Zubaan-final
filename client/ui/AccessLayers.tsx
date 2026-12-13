// client/ui/AccessLayers.tsx — the access modes that work on EVERY screen, Zubaan Command included:
//  • Captions: every line Zubaan says and every line the owner speaks, as big captions (Deaf Mode), with a flash and
//    a vibration when Zubaan speaks or the shop's data changes (a customer replied).
//  • Blindfold Mode: whatever the owner tabs to or points at is read aloud; each new screen announces itself.
//  • Head Control: the laptop camera follows the head to move a pointer; eyes closed for a moment = tap; resting on
//    a button = tap; a smile = "yes" (presses the on-screen Haan button, the same as a tap: the gate is unchanged).
//  • No-Text Mode: a picture menu (no words), each tile says its name aloud.
// UI only: nothing here writes, and the camera frames never leave the browser.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { actionRegistry, headPose, headPointer, FaceGestures, DwellTimer, DEFAULT_GAIN, PointerSmoother, HeadNodShake, clampSensitivity, HEAD_SENSITIVITY_DEFAULT, type HeadCalib, type Lm } from '@zubaan/shared';
const HC_SENS_KEY = 'zubaan.headcontrol.sensitivity';
const readSens = () => { try { return clampSensitivity(localStorage.getItem(HC_SENS_KEY) ?? HEAD_SENSITIVITY_DEFAULT); } catch { return HEAD_SENSITIVITY_DEFAULT; } };
import { Icon } from './Icon';
import { voiceBus } from '../voice/bus';
import { DATA_CHANGED_EVENT } from '../voice/dataChanged';
import { useAccess, setAccess, pick, appLang2, deviceSay } from '../voice/accessState';
import { openCamera, stopCamera, attachVideo } from '../voice/camera';
import { loadFace, frameLoop, blend } from '../voice/vision';
import { actionLabel, screenLabel } from '../voice/voiceControl';

const ALERT_EVENT = 'zubaan:alert';
/** Flash the screen edge and vibrate (Deaf Mode alerts). */
export function alertPulse(kind: 'speech' | 'say' | 'data' | 'test') {
  window.dispatchEvent(new CustomEvent(ALERT_EVENT, { detail: { kind } }));
  try { navigator.vibrate?.(kind === 'data' ? [120, 80, 120] : 160); } catch { /* no vibration motor */ }
}

export const AccessLayers: React.FC<{ currentScreen: string; commandOpen: boolean; navigate: (screen: string) => void; openCommand: () => void }> = ({ currentScreen, commandOpen, navigate, openCommand }) => {
  const a = useAccess();
  return (
    <>
      {a.deaf && <CaptionLayer />}
      <AlertFlash enabled={a.deaf} />
      {a.blindfold && <BlindfoldReader screen={commandOpen ? 'command' : currentScreen} />}
      {a.headcontrol && <HeadControlLayer />}
      {a.notext && <NoTextLayer navigate={navigate} openCommand={openCommand} />}
    </>
  );
};

// ── captions ─────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Cap { who: 'zubaan' | 'owner'; text: string; live: boolean; at: number }
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const CaptionLayer: React.FC = () => {
  const [caps, setCaps] = useState<Cap[]>([]);
  const [hidden, setHidden] = useState(false);
  const [, tick] = useState(0);
  const put = useCallback((who: Cap['who'], text: string, live: boolean) => {
    const t = String(text || '').trim(); if (!t) return;
    setHidden(false);
    setCaps((cs) => {
      const last = cs[cs.length - 1];
      // a live line grows in place; the same line said twice (spoken + transcribed) shows once
      if (last && last.who === who && (last.live || norm(last.text) === norm(t) || norm(t).startsWith(norm(last.text)))) return [...cs.slice(0, -1), { who, text: t, live, at: Date.now() }];
      return [...cs, { who, text: t, live, at: Date.now() }].slice(-3);
    });
  }, []);
  useEffect(() => {
    const onCap = (e: Event) => { const d = (e as CustomEvent).detail || {}; put('zubaan', d.text, false); if (d.who === 'zubaan') alertPulse('say'); };
    const onCmd = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (d.type === 'owner-line') put('owner', d.text, !d.final);
      if (d.type === 'model-line') put('zubaan', d.text, !d.final);
    };
    window.addEventListener('zubaan:caption', onCap);
    window.addEventListener('zubaan:command-event', onCmd);
    const offI = voiceBus.on('voice.interim', (d) => put('owner', d?.text, true));
    const offF = voiceBus.on('voice.final', (d) => put('owner', d?.text, false));
    const iv = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => { window.removeEventListener('zubaan:caption', onCap); window.removeEventListener('zubaan:command-event', onCmd); offI(); offF(); window.clearInterval(iv); };
  }, [put]);
  const shown = caps.filter((c) => Date.now() - c.at < 12000).slice(-2);
  if (hidden || !shown.length) return null;
  return (
    <div className="cap-layer" role="log" aria-live="polite" data-testid="caption-layer">
      {shown.map((c, i) => (
        <p key={`${c.at}-${i}`} className={`cap-line cap-${c.who} ${c.live ? 'cap-live' : ''}`} data-testid="caption-line" data-who={c.who}>
          <span className="cap-who">{c.who === 'zubaan' ? 'Zubaan' : pick('You', 'Aap')}</span>{c.text}
        </p>
      ))}
      <button type="button" className="cap-hide" data-voice="cap-hide" data-testid="cap-hide" onClick={() => setHidden(true)} aria-label={pick('Hide the captions', 'Caption chhupao')}><Icon name="x" size={16} /></button>
    </div>
  );
};

const AlertFlash: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const [n, setN] = useState(0);
  useEffect(() => {
    const on = (e: Event) => { const k = (e as CustomEvent).detail?.kind; if (enabled || k === 'test' || k === 'speech') setN((x) => x + 1); };
    const data = () => { if (enabled) alertPulse('data'); };
    window.addEventListener(ALERT_EVENT, on);
    window.addEventListener(DATA_CHANGED_EVENT, data);
    return () => { window.removeEventListener(ALERT_EVENT, on); window.removeEventListener(DATA_CHANGED_EVENT, data); };
  }, [enabled]);
  return n ? <div key={n} className="cap-flash" aria-hidden="true" data-testid="alert-flash" /> : null;
};

// ── Blindfold: read what is focused or pointed at, announce each screen ──────────────────────────────────────────────
function labelOf(el: HTMLElement): string {
  const dv = el.getAttribute('data-voice');
  const lang = appLang2();
  const fromAria = el.getAttribute('aria-label');
  if (fromAria) return fromAria;
  const text = (el.innerText || (el as HTMLInputElement).placeholder || '').replace(/\s+/g, ' ').trim();
  if (text) return text.slice(0, 90);
  if (dv) { const act = actionRegistry.getAll().find((x) => x.dataVoiceId === dv); if (act) return actionLabel(act, lang); }
  return '';
}
const BlindfoldReader: React.FC<{ screen: string }> = ({ screen }) => {
  const lang = appLang2();
  const voice = lang === 'en' ? 'en-IN' : 'hi-IN';
  const first = useRef(true);
  useEffect(() => {
    const name = screen === 'command' ? 'Zubaan Command' : screenLabel(screen, lang);
    const line = first.current ? pick(`Blindfold Mode is on. ${name}. Press Tab to move; everything is read aloud.`, `Blindfold Mode chalu hai. ${name}. Tab dabaiye; sab bolkar sunaya jaayega.`) : name;
    first.current = false;
    const t = window.setTimeout(() => void deviceSay(line, voice), 250);
    return () => window.clearTimeout(t);
  }, [screen, lang, voice]);
  useEffect(() => {
    let last: HTMLElement | null = null; let timer = 0;
    const pickEl = (t: EventTarget | null) => (t instanceof HTMLElement ? t.closest('button, a, input, select, textarea, [role="button"], [role="tab"], [role="switch"], [data-voice]') as HTMLElement | null : null);
    const read = (el: HTMLElement | null) => {
      if (!el || el === last) return;
      last = el;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { const l = labelOf(el); if (l) void deviceSay(l, voice, { rate: 1.05 }); }, 180);
    };
    const onFocus = (e: FocusEvent) => read(pickEl(e.target));
    const onOver = (e: MouseEvent) => read(pickEl(e.target));
    document.addEventListener('focusin', onFocus);
    document.addEventListener('mouseover', onOver);
    document.documentElement.classList.add('ax-blind');
    return () => { document.removeEventListener('focusin', onFocus); document.removeEventListener('mouseover', onOver); document.documentElement.classList.remove('ax-blind'); window.clearTimeout(timer); };
  }, [voice]);
  return null;
};

// ── Head Control ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CLICKABLE = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"], summary';
const HeadControlLayer: React.FC = () => {
  const video = useRef<HTMLVideoElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const calib = useRef<HeadCalib | null>(null);
  const samples = useRef<Array<{ yaw: number; pitch: number }>>([]);
  const [state, setState] = useState<'starting' | 'centre' | 'on' | 'error'>('starting');
  const [problem, setProblem] = useState('');
  const [target, setTarget] = useState('');
  // sensitivity (default low): scales how far the head moves the cursor; saved on this device
  const [sens, setSens] = useState(readSens);
  const sensRef = useRef(sens);
  const [nodTick, setNodTick] = useState('');
  const recentre = useCallback(() => { calib.current = null; samples.current = []; setState('centre'); }, []);

  useEffect(() => {
    let alive = true;
    let marked: HTMLElement | null = null;
    (async () => {
      const [cr, face] = await Promise.all([openCamera('user', 640), loadFace().catch(() => null)]);
      if (!alive) { stopCamera(cr.stream); return; }
      if (!cr.stream) { setState('error'); setProblem(cr.problem || ''); return; }
      if (!face) { stopCamera(cr.stream); setState('error'); setProblem(pick('Face tracking could not load. Reload and try again.', 'Chehre ki pehchaan load nahi hui. Reload karke phir try kijiye.')); return; }
      stream.current = cr.stream;
      const v = video.current; if (!v) return;
      await attachVideo(v, cr.stream);
      setState('centre');
      const gestures = new FaceGestures(); const dwell = new DwellTimer(1600);
      let smooth = new PointerSmoother(window.innerWidth / 2, window.innerHeight / 2); const nod = new HeadNodShake(); let lastT = -1;
      let nodTarget: HTMLElement | null = null; // the item highlighted when the nod began (the nod itself moves the head)
      const ids = new WeakMap<HTMLElement, number>(); let seq = 0;
      frameLoop((t) => {
        if (!v.videoWidth || v.currentTime === lastT) return;
        lastT = v.currentTime;
        const res = face.detectForVideo(v, t);
        const lm = res.faceLandmarks?.[0] as Lm[] | undefined;
        const pose = lm ? headPose(lm) : null;
        if (!pose) return;
        if (!calib.current) {
          samples.current.push(pose);
          if (samples.current.length >= 15) {
            const n = samples.current.length;
            calib.current = { yaw: samples.current.reduce((s, p) => s + p.yaw, 0) / n, pitch: samples.current.reduce((s, p) => s + p.pitch, 0) / n, ...DEFAULT_GAIN };
            smooth = new PointerSmoother(window.innerWidth / 2, window.innerHeight / 2);
            setState('on');
          }
          return;
        }
        const c0 = calib.current; const k = sensRef.current;
        const p = headPointer(pose, { ...c0, gainX: c0.gainX * k, gainY: c0.gainY * k });
        // calmer cursor: 60% slower follow, moving average and a dead zone
        const { x: sx, y: sy } = smooth.update(p.x * window.innerWidth, p.y * window.innerHeight);
        const gesture = nod.update(pose.pitch - c0.pitch, pose.yaw - c0.yaw, t);
        if (dot.current) dot.current.style.transform = `translate(${sx.toFixed(0)}px, ${sy.toFixed(0)}px)`;
        const hit = (document.elementFromPoint(sx, sy) as HTMLElement | null)?.closest(CLICKABLE) as HTMLElement | null;
        const el = hit && !hit.closest('.hc-ignore') ? hit : null;
        if (el !== marked) { marked?.removeAttribute('data-hc-target'); el?.setAttribute('data-hc-target', '1'); marked = el; setTarget(el ? labelOf(el).slice(0, 40) : ''); }
        let key: string | null = null;
        if (el) { if (!ids.has(el)) ids.set(el, ++seq); key = String(ids.get(el)); }
        const cats = res.faceBlendshapes?.[0]?.categories;
        const ev = gestures.update({ blink: blend(cats, 'eyeBlinkLeft', 'eyeBlinkRight'), smile: blend(cats, 'mouthSmileLeft', 'mouthSmileRight') }, t);
        const dwellFire = dwell.update(key, t);
        const prog = Math.max(gestures.progress(t), dwell.progress(t));
        if (ring.current) ring.current.style.strokeDasharray = `${(prog * 101).toFixed(1)} 101`;
        const press = (x: HTMLElement) => { x.focus?.(); if (!/^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName)) x.click(); try { navigator.vibrate?.(30); } catch { /* */ } };
        if (pose.pitch - c0.pitch < 0.03) nodTarget = marked; // remember the item before the head dips
        if (gesture) {
          // a proposal waits: nod = yes, shake = no; otherwise a nod presses the highlighted item (one gesture = one action)
          const yes = document.querySelector('[data-voice="confirm-yes"]') as HTMLElement | null;
          const no = document.querySelector('[data-voice="confirm-no"]') as HTMLElement | null;
          const waiting = Boolean(yes && yes.offsetParent !== null);
          if (gesture === 'nod') { if (waiting) press(yes!); else if (nodTarget) press(nodTarget); }
          if (gesture === 'shake' && waiting && no) press(no);
          setNodTick(gesture === 'nod' ? pick('✓ nod', '✓ haan (sir)') : pick('✕ shake', '✕ nahi (sir)'));
          window.setTimeout(() => setNodTick(''), 900);
        } else if (ev === 'yes') {
          const yes = document.querySelector('[data-voice="confirm-yes"]') as HTMLElement | null;
          if (yes && yes.offsetParent !== null) press(yes); else if (el) press(el);
        } else if ((ev === 'tap' || dwellFire) && el) press(el);
      }, () => alive, 20);
    })();
    return () => { alive = false; marked?.removeAttribute('data-hc-target'); stopCamera(stream.current); stream.current = null; };
  }, []);

  return (
    <>
      <div ref={dot} className={`hc-dot ${state === 'on' ? '' : 'hc-dot-off'}`} aria-hidden="true" data-testid="hc-dot">
        <svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="3" /><circle ref={ring} cx="20" cy="20" r="16" fill="none" stroke="#fbbf24" strokeWidth="3" strokeDasharray="0 101" transform="rotate(-90 20 20)" /><circle cx="20" cy="20" r="5" fill="#fbbf24" /></svg>
      </div>
      <aside className="hc-panel hc-ignore" data-testid="hc-panel" aria-label="Head Control">
        <video ref={video} muted playsInline className="hc-video" />
        <div className="hc-info">
          <b><Icon name="face" size={14} /> Head Control</b>
          <span data-testid="hc-state">{state === 'starting' ? pick('Starting the camera…', 'Camera chalu ho raha hai…') : state === 'centre' ? pick('Look at the middle of the screen…', 'Screen ke beech mein dekhiye…') : state === 'error' ? problem : target ? pick(`On: ${target}`, `Par: ${target}`) : pick('Turn your head to move', 'Sir ghumaiye')}</span>
        </div>
        {nodTick && <span className="hc-nod" data-testid="hc-nod" role="status" style={{ color: '#4ade80', fontWeight: 700 }}>{nodTick}</span>}
        <label className="hc-sens" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>{pick('Sensitivity', 'Sensitivity')}
          <input type="range" min={0.3} max={1.5} step={0.1} value={sens} data-voice="hc-sensitivity" data-testid="hc-sensitivity" aria-label={pick('Head Control sensitivity', 'Head Control sensitivity')}
            onChange={(e) => { const v = clampSensitivity(e.target.value); setSens(v); sensRef.current = v; try { localStorage.setItem(HC_SENS_KEY, String(v)); } catch { /* */ } }} />
        </label>
        <button type="button" className="zb-btn" data-voice="hc-center" data-testid="hc-center" onClick={recentre}>{pick('Centre', 'Beech')}</button>
        <button type="button" className="zb-btn" data-voice="hc-stop" data-testid="hc-stop" onClick={() => setAccess('headcontrol', false)} aria-label={pick('Turn Head Control off', 'Head Control band')}><Icon name="x" size={14} /></button>
      </aside>
    </>
  );
};

// ── No-Text Mode: a picture menu; each tile says its name ────────────────────────────────────────────────────────────
const TILES: Array<{ id: string; icon: string; tone: string; en: string; hi: string; screen?: string; command?: boolean }> = [
  { id: 'home', icon: 'home', tone: '#2dd4bf', en: 'Home', hi: 'Home', screen: 'home' },
  { id: 'command', icon: 'cpu', tone: '#f97316', en: 'Talk to Zubaan', hi: 'Zubaan se baat', command: true },
  { id: 'orders', icon: 'notebook', tone: '#60a5fa', en: 'Orders', hi: 'Order', screen: 'promise-ledger' },
  { id: 'money', icon: 'wallet', tone: '#34d399', en: 'Today\'s money', hi: 'Aaj ka hisaab', screen: 'daily-hisaab' },
  { id: 'bill', icon: 'image', tone: '#a78bfa', en: 'Picture Bill', hi: 'Picture Bill', screen: 'picture-bill' },
  { id: 'note', icon: 'eyeOff', tone: '#f472b6', en: 'Which note', hi: 'Kaunsa note', screen: 'blindfold' },
  { id: 'captions', icon: 'captions', tone: '#38bdf8', en: 'Captions', hi: 'Caption', screen: 'deaf-mode' },
  { id: 'signs', icon: 'hand', tone: '#2dd4bf', en: 'Hand signs', hi: 'Haath ke ishaare', screen: 'sign-speak' },
  { id: 'cut', icon: 'scissors', tone: '#fbbf24', en: 'Smart Cut', hi: 'Smart Cut', screen: 'smart-cut' },
  { id: 'design', icon: 'lock', tone: '#fb7185', en: 'Design Lock', hi: 'Design Lock', screen: 'design-lock' },
  { id: 'workers', icon: 'user', tone: '#c084fc', en: 'Workers', hi: 'Karigar', screen: 'worker-wages' },
  { id: 'records', icon: 'database', tone: '#94a3b8', en: 'Records', hi: 'Records', screen: 'records' },
];
const NoTextLayer: React.FC<{ navigate: (screen: string) => void; openCommand: () => void }> = ({ navigate, openCommand }) => {
  const [open, setOpen] = useState(true);
  const lang = appLang2(); const voice = lang === 'en' ? 'en-IN' : 'hi-IN';
  const sayName = (t: typeof TILES[number]) => void deviceSay(lang === 'en' ? t.en : t.hi, voice);
  useEffect(() => { void deviceSay(pick('Picture menu. Touch a picture to hear it.', 'Tasveer menu. Tasveer chhooiye, naam sunaai dega.'), voice); }, [voice]);
  if (!open) {
    return (
      <button type="button" className="nt-fab" data-voice="nt-open" data-testid="nt-open" onClick={() => setOpen(true)} onMouseEnter={() => void deviceSay(pick('Picture menu', 'Tasveer menu'), voice)} aria-label={pick('Open the picture menu', 'Tasveer menu kholo')}>
        <Icon name="grid" size={30} />
      </button>
    );
  }
  return (
    <div className="nt-layer" role="dialog" aria-label={pick('Picture menu', 'Tasveer menu')} data-testid="nt-layer">
      <div className="nt-grid">
        {TILES.map((t) => (
          <button key={t.id} type="button" className="nt-tile" data-voice="nt-tile" data-testid={`nt-tile-${t.id}`} style={{ ['--nt' as any]: t.tone }} aria-label={lang === 'en' ? t.en : t.hi}
            onMouseEnter={() => sayName(t)} onFocus={() => sayName(t)}
            onClick={() => { sayName(t); setOpen(false); if (t.command) openCommand(); else if (t.screen) navigate(t.screen); }}>
            <Icon name={t.icon} size={64} />
          </button>
        ))}
      </div>
      <div className="nt-bar">
        <button type="button" className="nt-round" data-voice="nt-close" data-testid="nt-close" onClick={() => setOpen(false)} aria-label={pick('Close the picture menu', 'Tasveer menu band')} onMouseEnter={() => void deviceSay(pick('Close', 'Band karo'), voice)}><Icon name="x" size={34} /></button>
        <button type="button" className="nt-round nt-off" data-voice="nt-mode" data-testid="nt-mode" onClick={() => setAccess('notext', false)} aria-label={pick('Turn No-Text Mode off', 'No-Text Mode band')} onMouseEnter={() => void deviceSay(pick('Turn the picture mode off', 'Tasveer mode band karo'), voice)}><Icon name="file" size={30} /></button>
      </div>
    </div>
  );
};
