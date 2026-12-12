// client/modules/Blindfold.tsx — Blindfold Mode's counter: hold a note up to the camera (the laptop webcam works) and
// Zubaan says which note it is; it keeps a running count of what the customer handed over, and code works out the
// change as notes and coins. Space or Enter reads the note in front of the camera, so it works without looking.
// The photo goes to the server once to be read and is dropped there: never stored.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { changeFor, changeLine, type ChangeResult } from '@zubaan/shared';
import { PageHead, Chip } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { MoneyPictures, Note } from '../ui/Money';
import { openCamera, stopCamera, attachVideo, grabJpeg } from '../voice/camera';
import { pick, appLang2, useAccess, setAccess } from '../voice/accessState';

export const BLINDFOLD_EVENT = 'zubaan:blindfold';
export const blindfoldInbox: { action: 'scan' | 'change' | null; change?: { price: number; paid: number } } = { action: null };
interface Read { denomination: number | null; sure: boolean; withdrawn: boolean; line_en: string; line_hi: string; at: number }

export const Blindfold: React.FC<{ speak: (line: string) => Promise<void> }> = ({ speak }) => {
  const L = appLang2();
  const access = useAccess();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<'off' | 'starting' | 'on'>('off');
  const [problem, setProblem] = useState('');
  const [reading, setReading] = useState(false);
  const [last, setLast] = useState<Read | null>(null);
  const [notes, setNotes] = useState<number[]>([]);
  const [auto, setAuto] = useState(false);
  const [price, setPrice] = useState('');
  const [paid, setPaid] = useState('');
  const [change, setChange] = useState<ChangeResult | null>(null);
  const lastLine = useRef('');
  const say = useCallback(async (line: string) => { lastLine.current = line; await speak(line); }, [speak]);
  const received = notes.reduce((s, n) => s + n, 0);

  const startCam = useCallback(async () => {
    if (stream.current) return true;
    setCam('starting'); setProblem('');
    const r = await openCamera('environment', 1280);
    if (!r.stream) { setCam('off'); setProblem(r.problem || ''); void say(r.problem || ''); return false; }
    stream.current = r.stream;
    setCam('on');
    await new Promise((res) => requestAnimationFrame(res));
    if (video.current) await attachVideo(video.current, r.stream);
    return true;
  }, [say]);
  const stopCam = useCallback(() => { stopCamera(stream.current); stream.current = null; setCam('off'); setAuto(false); }, []);
  useEffect(() => () => stopCamera(stream.current), []);

  const scan = useCallback(async () => {
    if (reading) return;
    if (!stream.current) { const ok = await startCam(); if (!ok) return; await new Promise((r) => setTimeout(r, 700)); }
    const v = video.current; const shot = v ? grabJpeg(v, 1024) : null;
    if (!shot) { void say(pick('The camera has no picture yet. Try again.', 'Camera mein abhi tasveer nahi aayi. Phir koshish kijiye.')); return; }
    setReading(true);
    try {
      const r = await fetch('/api/access/note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image_b64: shot.b64, mime: shot.mime }) });
      const j = await r.json();
      if (!r.ok) { setLast(null); setProblem(j.message || ''); await say(`${j.message || ''} ${j.next_step || ''}`.trim()); return; }
      const read: Read = { ...j, at: Date.now() };
      setLast(read); setProblem('');
      await say(L === 'en' ? read.line_en : read.line_hi);
    } catch { await say(pick('The note could not be read right now.', 'Abhi note padha nahi gaya.')); } finally { setReading(false); }
  }, [reading, startCam, say, L]);

  // auto: read again only when the picture has changed and then held still (small grey frames compared by code)
  useEffect(() => {
    if (!auto || cam !== 'on') return;
    const c = document.createElement('canvas'); c.width = 32; c.height = 24; const g = c.getContext('2d', { willReadFrequently: true });
    let prev: Uint8ClampedArray | null = null; let base: Uint8ClampedArray | null = null; let still = 0; let alive = true;
    const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]); return d / (a.length / 4); };
    const tick = async () => {
      if (!alive) return;
      const v = video.current;
      if (g && v && v.readyState >= 2) {
        g.drawImage(v, 0, 0, 32, 24); const now = g.getImageData(0, 0, 32, 24).data;
        if (prev && diff(now, prev) < 6) still++; else still = 0;
        prev = new Uint8ClampedArray(now);
        if (still >= 3 && (!base || diff(now, base) > 18)) { base = new Uint8ClampedArray(now); still = 0; await scan(); }
      }
      if (alive) setTimeout(tick, 250);
    };
    void tick();
    return () => { alive = false; };
  }, [auto, cam, scan]);

  const addLast = () => {
    if (!last?.denomination || !last.sure) { void say(pick('Read a note clearly first.', 'Pehle note saaf padhwaiye.')); return; }
    const next = [...notes, last.denomination];
    setNotes(next);
    const total = next.reduce((s, n) => s + n, 0);
    void say(pick(`Added ₹${last.denomination}. Received so far ₹${total}.`, `₹${last.denomination} joda. Ab tak mile ₹${total}.`));
  };
  const work = useCallback((p?: number, g?: number) => {
    const pr = p ?? Number(price); const pd = g ?? (Number(paid) || received);
    if (!(pr > 0) || !(pd > 0)) { void say(pick('Say the bill amount and what the customer gave.', 'Bill kitna hai aur grahak ne kitna diya, boliye.')); return; }
    const r = changeFor(pr, pd);
    setChange(r);
    void say(changeLine(r, L));
  }, [price, paid, received, say, L]);

  // voice: "which note is this" / "bill 365, gave 500" (the note_check and change_calc tools)
  useEffect(() => {
    const take = () => {
      const a = blindfoldInbox.action; if (!a) return;
      blindfoldInbox.action = null;
      if (a === 'scan') void scan();
      if (a === 'change' && blindfoldInbox.change) { const c = blindfoldInbox.change; setPrice(String(c.price)); setPaid(String(c.paid)); setChange(changeFor(c.price, c.paid)); }
    };
    take();
    window.addEventListener(BLINDFOLD_EVENT, take);
    return () => window.removeEventListener(BLINDFOLD_EVENT, take);
  }, [scan]);
  // keyboard: Space / Enter reads the note (unless typing in a box)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName)) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); void scan(); }
      if (e.key.toLowerCase() === 'r' && lastLine.current) void speak(lastLine.current);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [scan, speak]);

  return (
    <div className="zb-page bf-page" data-voice="blindfold-screen" data-testid="blindfold">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="eyeOff" size={20} />Blindfold Mode</span>}
        sub={pick('Hold a note up to the camera: Zubaan says which note it is. Space reads it; R repeats. Change is worked out by code.', 'Note camera ke saamne pakdiye: Zubaan batati hai kaunsa note hai. Space se padhe; R se dobara. Wapas kitna, code nikaalta hai.')}
        actions={
          <button type="button" className={`zb-btn ${access.blindfold ? 'zb-btn-primary' : ''}`} data-voice="bf-mode" data-testid="bf-mode" aria-pressed={access.blindfold} onClick={() => setAccess('blindfold', !access.blindfold)}>
            {access.blindfold ? pick('Blindfold Mode: on', 'Blindfold Mode: chalu') : pick('Turn Blindfold Mode on', 'Blindfold Mode chalu karo')}
          </button>
        }
      />
      <div className="bf-grid">
        <section className="zb-card bf-cam">
          <div className={`bf-video ${cam === 'on' ? 'bf-video-on' : ''} ${reading ? 'bf-reading' : ''}`}>
            <video ref={video} muted playsInline className="bf-video-el" data-testid="bf-video" />
            {cam !== 'on' && <div className="bf-video-off"><Icon name="camera" size={44} /><span>{cam === 'starting' ? pick('Starting the camera…', 'Camera chalu ho raha hai…') : pick('Camera off', 'Camera band')}</span></div>}
            <div className="bf-frame" aria-hidden="true" />
            {reading && <div className="bf-scanline" aria-hidden="true" />}
          </div>
          <div className="zb-actions">
            <button type="button" className="zb-btn" data-voice="bf-camera" data-testid="bf-camera" onClick={() => (cam === 'on' ? stopCam() : void startCam())}>
              <Icon name="camera" size={14} className="mr-1 inline" />{cam === 'on' ? pick('Stop camera', 'Camera band') : pick('Start camera', 'Camera chalu')}
            </button>
            <button type="button" className="zb-btn zb-btn-primary bf-scan-btn" data-voice="bf-scan" data-testid="bf-scan" disabled={reading} onClick={() => void scan()}>
              {reading ? pick('Reading…', 'Padh rahi hoon…') : pick('Which note is this?', 'Kaunsa note hai?')}
            </button>
            <button type="button" className={`zb-btn ${auto ? 'zb-btn-primary' : ''}`} data-voice="bf-auto" data-testid="bf-auto" aria-pressed={auto} onClick={() => { setAuto((a) => !a); if (cam !== 'on') void startCam(); }}>
              {auto ? pick('Auto: on', 'Apne aap: chalu') : pick('Read by itself', 'Apne aap padho')}
            </button>
          </div>
          {problem && <p className="zb-note" data-testid="bf-problem">{problem}</p>}
          <div className="bf-result" aria-live="assertive" data-testid="bf-result">
            {last ? (
              <>
                {last.denomination ? <Note value={last.denomination} size={120} /> : <Icon name="help" size={48} />}
                <p className="bf-result-line">{L === 'en' ? last.line_en : last.line_hi}</p>
                {last.denomination && last.sure && <button type="button" className="zb-btn zb-btn-primary" data-voice="bf-add" data-testid="bf-add" onClick={addLast}>+ ₹{last.denomination} {pick('received', 'mile')}</button>}
              </>
            ) : <p className="zb-sub">{pick('No note read yet.', 'Abhi koi note nahi padha.')}</p>}
            <button type="button" className="zb-btn" data-voice="bf-repeat" data-testid="bf-repeat" onClick={() => lastLine.current && void speak(lastLine.current)}>{pick('Say it again', 'Phir se bolo')}</button>
          </div>
        </section>

        <section className="zb-card bf-count">
          <h3 className="bf-h">{pick('Received from the customer', 'Grahak se mile')}</h3>
          <p className="bf-big" data-testid="bf-received">₹{received.toLocaleString('en-IN')}</p>
          <div className="bf-notes">{notes.map((n, i) => <Note key={i} value={n} size={56} />)}</div>
          {notes.length > 0 && <button type="button" className="zb-btn" data-voice="bf-clear" data-testid="bf-clear" onClick={() => { setNotes([]); void say(pick('Count cleared.', 'Ginti saaf.')); }}>{pick('Start the count again', 'Ginti phir se')}</button>}

          <h3 className="bf-h">{pick('Change to give back', 'Wapas kitna dena hai')}</h3>
          <div className="bf-change-form">
            <label><span>{pick('Bill ₹', 'Bill ₹')}</span><input data-voice="bf-price" data-testid="bf-price" type="number" inputMode="numeric" min="0" className="sc-input sc-num" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={pick('Bill amount', 'Bill kitna')} /></label>
            <label><span>{pick('Customer gave ₹', 'Grahak ne diya ₹')}</span><input data-voice="bf-paid" data-testid="bf-paid" type="number" inputMode="numeric" min="0" className="sc-input sc-num" value={paid} placeholder={received ? String(received) : ''} onChange={(e) => setPaid(e.target.value)} aria-label={pick('Customer gave', 'Grahak ne diya')} /></label>
            <button type="button" className="zb-btn zb-btn-primary" data-voice="bf-change" data-testid="bf-change" onClick={() => work()}>{pick('Work it out', 'Nikaalo')}</button>
          </div>
          {change && (
            <div className="bf-change" data-testid="bf-change-result" aria-live="polite">
              {change.ok
                ? change.change ? <><p className="bf-big bf-ok">₹{change.change.toLocaleString('en-IN')} {pick('back', 'wapas')}</p><MoneyPictures pieces={change.pieces} size={76} testid="bf-change-pieces" /></>
                  : <p className="bf-big bf-ok">{pick('Exact money', 'Poore paise')}</p>
                : <p className="bf-big bf-due">₹{change.short.toLocaleString('en-IN')} {pick('more needed', 'aur chahiye')}</p>}
              <p className="zb-sub">{changeLine(change, L)}</p>
              {change.ok && change.change > 0 && <Chip tone="ok">{pick('Fewest notes and coins, worked out by code', 'Sabse kam note aur sikke, code se nikale')}</Chip>}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
