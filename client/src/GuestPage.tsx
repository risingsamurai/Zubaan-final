import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Icon } from '../ui/Icon';
import { RecognizerAdapter } from '../voice/recognizer.js';
import { Speaker, findVoiceForLanguage } from '../voice/speaker.js';
import { guestT, pictureBill, todayIst } from '@zubaan/shared';
import { PictureBillView } from '../ui/PictureBillView';
import { HelpCard } from '../ui/HelpCard.js';
import '../src/index.css';

type GuestLang = 'hi' | 'en';

interface LoadError {
  type: 'not_found' | 'expired' | 'offline';
  title: string;
  message: string;
}

interface SaveError {
  message: string;
  code?: string;
}

const LOCALE: Record<GuestLang, string> = { hi: 'hi-IN', en: 'en-IN' };
/** The longest clip kept (90 s, about 0.7 MB at 64 kbps); the reply is still saved after it. Tests may shorten it. */
const maxClipMs = () => Number((window as any).__zubaanMaxClipMs) || 90000;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const GuestPage: React.FC = () => {
  const token = (window as any).GUEST_TOKEN || window.location.pathname.split('/c/')[1] || '';
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [status, setStatus] = useState<string>('idle');
  const [customerDecision, setCustomerDecision] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<'haan' | 'nahi' | null>(null);
  const [transcript, setTranscript] = useState<string>('');
  const [savedAudioSha, setSavedAudioSha] = useState<string | null>(null);
  const [hasAudio, setHasAudio] = useState<boolean>(false);
  const [micUnavailable, setMicUnavailable] = useState<boolean>(false);
  const [lang, setLang] = useState<GuestLang>('hi');
  const [summary, setSummary] = useState<{ text_hi: string; text_en: string; text: string } | null>(null);
  const [noVoiceLang, setNoVoiceLang] = useState<string | null>(null);
  const [classifying, setClassifying] = useState(false);

  const gt = guestT(lang);
  const recognizerRef = useRef<RecognizerAdapter | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  // the customer's clip: when it started and stopped (its length goes with it), the stop in progress, the 90 s cap
  const recStartRef = useRef(0);
  const recStopAtRef = useRef(0);
  const recStoppedRef = useRef<Promise<void> | null>(null);
  const capTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [canHear, setCanHear] = useState(true); // false: this browser has no speech recognition (say it, then tap)
  const langRef = useRef<GuestLang>('hi');
  langRef.current = lang;

  const summaryText = summary ? (lang === 'en' ? summary.text_en : summary.text_hi) : '';

  const storeLang = useCallback((l: GuestLang) => {
    fetch(`/api/guest/${token}/lang`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: l }),
    }).catch(() => {});
  }, [token]);

  const loadCommitment = useCallback(() => {
    if (!token) {
      setLoadError({
        type: 'not_found',
        title: guestT('hi').linkNotFound,
        message: guestT('hi').askOwner,
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);

    fetch(`/api/guest/${token}`)
      .then(async (r) => {
        const json = await r.json().catch(() => null);
        if (!r.ok) {
          if (r.status === 410 || json?.code === 'TOKEN_EXPIRED') {
            throw { type: 'expired', title: guestT('hi').linkExpired, message: guestT('hi').askOwner };
          }
          if (r.status === 404 || json?.code === 'TOKEN_NOT_FOUND') {
            throw { type: 'not_found', title: guestT('hi').linkNotFound, message: guestT('hi').askOwner };
          }
          throw { type: 'offline', title: guestT('hi').linkLoadFailed, message: json?.message || guestT('hi').askOwner };
        }
        return json;
      })
      .then((res) => {
        setData(res.data);
        const pref = res.data?.preferred_lang;
        const nav = typeof navigator !== 'undefined' ? navigator.language : 'hi';
        const initial: GuestLang = pref === 'en' || pref === 'hi'
          ? pref
          : nav.toLowerCase().startsWith('en') ? 'en' : 'hi';
        setLang(initial);
        langRef.current = initial;
        storeLang(initial);
        if (res.data?.status === 'acknowledged') {
          setCustomerDecision('haan');
        } else if (res.data?.status === 'disputed') {
          setCustomerDecision('nahi');
        }
        setLoading(false);
      })
      .catch((err: any) => {
        setLoadError({
          type: err?.type || 'offline',
          title: err?.title || guestT('hi').linkLoadFailed,
          message: err?.message || guestT('hi').askOwner,
        });
        setLoading(false);
      });
  }, [token, storeLang]);

  // Fetch the bilingual summary once data loads
  useEffect(() => {
    if (!token || !data) return;
    fetch(`/api/guest/${token}/summary`)
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => { if (s) setSummary(s); })
      .catch(() => {});
  }, [token, data]);

  useEffect(() => {
    loadCommitment();
    speakerRef.current = new Speaker(LOCALE[langRef.current]);
    speakerRef.current.setCallbacks(
      undefined,
      undefined,
      (_l, _text) => setNoVoiceLang(_l)
    );
    return () => {
      if (capTimerRef.current) clearTimeout(capTimerRef.current);
      try { if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop(); } catch { /* */ }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  /** Stop the clip, wait for the recorder's last piece of audio, then turn the microphone off. Safe to call twice. */
  const stopRecording = useCallback((): Promise<void> => {
    if (capTimerRef.current) { clearTimeout(capTimerRef.current); capTimerRef.current = null; }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      recStopAtRef.current = Date.now();
      recStoppedRef.current = new Promise<void>((done) => {
        const t = setTimeout(done, 1500);
        mr.addEventListener('stop', () => { clearTimeout(t); done(); }, { once: true }); // comes after the last dataavailable
        try { mr.stop(); } catch { clearTimeout(t); done(); }
      });
    }
    return (recStoppedRef.current || Promise.resolve()).then(() => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setRecording(false);
    });
  }, []);

  // the seconds shown next to the red recording dot
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecSecs(Math.floor((Date.now() - recStartRef.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [recording]);

  const switchLang = (l: GuestLang) => {
    if (l === lang) return;
    setLang(l);
    langRef.current = l;
    storeLang(l);
    setNoVoiceLang(null);
    if (speakerRef.current) {
      speakerRef.current.setLang(LOCALE[l]);
      // Re-render summary and re-speak in the new language
      const text = l === 'en' ? summary?.text_en : summary?.text_hi;
      if (text && status !== 'done') {
        setStatus('speaking_summary');
        speakerRef.current.speak(text).then(() => {
          setStatus((prev) => (prev === 'speaking_summary' ? 'idle' : prev));
        });
      }
    }
  };

  const startVoiceInteraction = async () => {
    setStatus('speaking_summary');
    setSaveError(null);
    setNoVoiceLang(null);
    const l = langRef.current;
    const text = l === 'en' ? summary?.text_en : summary?.text_hi;
    const speakText = text || summaryText || '';

    setCanHear(Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        let mr: MediaRecorder;
        try { mr = new MediaRecorder(stream, { audioBitsPerSecond: 64000 }); } catch { mr = new MediaRecorder(stream); }
        audioChunksRef.current = [];
        mr.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        mr.start(100);
        mediaRecorderRef.current = mr;
        recStartRef.current = Date.now(); recStopAtRef.current = 0; recStoppedRef.current = null;
        setRecSecs(0); setRecording(true);
        capTimerRef.current = setTimeout(() => { void stopRecording(); }, maxClipMs());
        setMicUnavailable(false);
      } else {
        setMicUnavailable(true);
      }
    } catch (e) {
      console.warn('Microphone stream setup error (denied or unsupported):', e);
      setMicUnavailable(true);
    }

    const hasVoice = Boolean(findVoiceForLanguage(LOCALE[l]));
    if (!hasVoice) setNoVoiceLang(LOCALE[l]);

    speakerRef.current?.setLang(LOCALE[l]);
    speakerRef.current?.speak(speakText).then(() => {
      setStatus((prev) => (prev === 'speaking_summary' ? 'listening' : prev));
      try {
        recognizerRef.current = new RecognizerAdapter({
          onInterim: (t) => setTranscript(t),
          onFinal: (t) => {
            setTranscript(t);
            handleCustomerReply(t);
          },
        });
        recognizerRef.current.start(LOCALE[l]);
      } catch (err) {
        console.warn('Speech recognition not available:', err);
      }
    });
  };

  const classifyAndReply = async (text: string) => {
    setClassifying(true);
    try {
      const r = await fetch(`/api/guest/${token}/classify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: langRef.current }),
      });
      const j = await r.json().catch(() => null);
      const decision = j?.decision;
      if (decision === 'yes') {
        await sendDecision('haan');
      } else if (decision === 'no') {
        await sendDecision('nahi');
      } else {
        // edit/other: record as objection with the customer's own words
        await sendDecision('nahi');
      }
    } catch {
      // classification failed: re-listen rather than guess
      setStatus('listening');
      recognizerRef.current?.start(LOCALE[langRef.current]);
    } finally {
      setClassifying(false);
    }
  };

  const handleCustomerReply = (text: string) => {
    recognizerRef.current?.stop();
    void stopRecording(); // sendDecision waits for the clip's last piece
    const lower = text.toLowerCase();
    const quickYes = /\b(haan|han|yes|sahi|theek|ok|okay|correct|हाँ|हां|सही|ठीक)\b/i.test(text);
    const quickNo = /\b(nahi|nahin|no|galat|wrong|नहीं|गलत)\b/i.test(text);
    if (quickYes && !quickNo) {
      sendDecision('haan');
    } else if (quickNo && !quickYes) {
      sendDecision('nahi');
    } else {
      classifyAndReply(text);
    }
  };

  const sendDecision = async (decision: 'haan' | 'nahi', isRetry = false) => {
    setPendingDecision(decision);
    setStatus('submitting');
    setSaveError(null);
    speakerRef.current?.stop();
    recognizerRef.current?.stop();

    // the whole clip (the recorder's last piece arrives with its stop), and the microphone off
    await stopRecording();
    const clipMs = recStartRef.current ? Math.max(0, (recStopAtRef.current || Date.now()) - recStartRef.current) : 0;

    let audioBlob: Blob | null = null;
    if (audioChunksRef.current.length > 0) {
      try {
        audioBlob = new Blob(audioChunksRef.current, {
          type: audioChunksRef.current[0].type || 'audio/webm',
        });
      } catch (e) {
        console.warn('Audio blob assembly failed:', e);
      }
    }

    const formData = new FormData();
    formData.append('decision', decision);
    formData.append('lang', langRef.current);
    formData.append('note', transcript || (decision === 'haan' ? (langRef.current === 'en' ? 'yes, correct' : 'हाँ, सही है') : (langRef.current === 'en' ? 'no, wrong' : 'नहीं, गलत है')));

    if (audioBlob && audioBlob.size > 0) {
      if (audioBlob.size > 5 * 1024 * 1024) {
        setSaveError({
          code: 'AUDIO_TOO_LARGE',
          message: langRef.current === 'en' ? 'Audio too long (over 5 MB). Saving reply only.' : 'ऑडियो बहुत लंबा है (5 MB से ज़्यादा)। सिर्फ़ जवाब सेव हो रहा है।',
        });
      } else {
        formData.append('audio', audioBlob, 'response.webm');
        if (clipMs > 0) formData.append('duration_ms', String(clipMs));
      }
    }

    try {
      const resp = await fetch(`/api/guest/${token}/respond`, {
        method: 'POST',
        body: formData,
      });

      const res = await resp.json().catch(() => null);

      if (!resp.ok) {
        if ((resp.status === 413 || res?.code === 'AUDIO_TOO_LARGE') && !isRetry && audioBlob) {
          audioChunksRef.current = [];
          return sendDecision(decision, true);
        }
        throw new Error(res?.message || (langRef.current === 'en' ? 'Could not save reply. Please try again.' : 'जवाब सेव नहीं हो पाया। कृपया फिर कोशिश करें।'));
      }

      setCustomerDecision(decision);
      setPendingDecision(null);
      if (res.audio_sha256) setSavedAudioSha(res.audio_sha256);
      setHasAudio(Boolean(res.has_audio));
      setStatus('done');

      speakerRef.current?.setLang(LOCALE[langRef.current]);
      speakerRef.current?.speak(decision === 'haan' ? gt.thanksYes : gt.thanksNo);
    } catch (err: any) {
      console.error('[GuestPage] Error saving decision:', err);
      setStatus('error');
      setSaveError({
        message: err.message || (langRef.current === 'en' ? 'Could not save reply. Please try again.' : 'जवाब सेव नहीं हो पाया। फिर कोशिश करें।'),
      });
    }
  };

  // 1. Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-[#1a1a2e] text-white flex items-center justify-center p-4">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-gray-400 font-mono">{gt.loading}</p>
        </div>
      </div>
    );
  }

  // 2. Fatal Load Error
  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-[#1a1a2e] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-full max-w-md bg-[#16213e] border border-amber-500/40 rounded-2xl p-8 shadow-2xl space-y-4">
          <span className="inline-flex text-amber-300"><Icon name="alert" size={28} /></span>
          <h2 className="text-xl font-bold text-white tracking-wide">
            {loadError?.title || gt.linkNotFound}
          </h2>
          <p className="text-sm text-gray-300">
            {loadError?.message || gt.askOwner}
          </p>
          {loadError?.type === 'offline' && (
            <button
              onClick={loadCommitment}
              data-voice="guest-retry"
              className="mt-4 px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold rounded-lg transition"
            >
              {gt.retry}
            </button>
          )}
        </div>
      </div>
    );
  }

  // 3. Main Guest Interface
  return (
    <div className="min-h-screen bg-[#1a1a2e] text-[#e8e8e8] flex flex-col items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-[#16213e] border border-[#0f3460] rounded-2xl p-6 shadow-2xl space-y-6">
        {/* Language switch */}
        <div className="flex justify-center gap-2" data-voice="guest-lang-switch">
          <button
            onClick={() => switchLang('hi')}
            data-voice="guest-lang-hi"
            className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition ${lang === 'hi' ? 'bg-[#e94560] text-white' : 'bg-[#1a1a2e] text-gray-300 border border-[#0f3460]'}`}
          >
            हिन्दी
          </button>
          <button
            onClick={() => switchLang('en')}
            data-voice="guest-lang-en"
            className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition ${lang === 'en' ? 'bg-[#e94560] text-white' : 'bg-[#1a1a2e] text-gray-300 border border-[#0f3460]'}`}
          >
            English
          </button>
        </div>

        <HelpCard screen="guest" language={lang} />

        {/* Header */}
        <div className="text-center border-b border-[#0f3460] pb-4">
          <span className="text-xs uppercase tracking-wider text-gray-400 font-mono">{gt.title}</span>
          <h1 className="text-2xl font-bold text-white mt-1">{data.customer_name}</h1>
        </div>

        {/* Spoken summary text (large, in selected language) */}
        {summaryText && (
          <div className="p-4 bg-[#0f3460]/40 border border-[#0f3460] rounded-xl text-center" data-voice="guest-summary">
            <p className="text-base text-white leading-relaxed">{summaryText}</p>
          </div>
        )}

        {/* No matching voice notice */}
        {noVoiceLang && (
          <div className="p-3 bg-amber-950/50 border border-amber-700/50 rounded-lg text-xs text-amber-200 text-center" data-voice="guest-no-voice">
            {gt.noVoiceForLang.replace('{lang}', noVoiceLang)}
          </div>
        )}

        {/* Order Details */}
        <div className="bg-[#1a1a2e] p-4 rounded-xl border border-[#0f3460] space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-400">{gt.item}</span>
            <span className="font-semibold text-white">{data.item || 'Order'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">{gt.total}</span>
            <span className="font-bold text-white">₹{data.total_amount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">{gt.advance}</span>
            <span className="font-bold text-emerald-400">₹{data.advance_paid}</span>
          </div>
          <div className="flex justify-between text-base pt-2 border-t border-[#0f3460]">
            <span className="text-gray-300 font-medium">{gt.balance}</span>
            <span className="font-black text-amber-400">₹{data.balance}</span>
          </div>
          {data.delivery_date && (
            <div className="flex justify-between text-xs text-gray-400 pt-1">
              <span>{gt.deliveryDate}</span>
              <span className="font-mono text-gray-200">{data.delivery_date}</span>
            </div>
          )}
        </div>

        {/* Picture Bill: the same order as pictures (items, notes, moons until the ready day), read aloud on a tap */}
        <section className="pb-guest" data-testid="guest-picture-bill" aria-label="Picture Bill">
          <PictureBillView where="guest" compact lang={lang}
            bill={pictureBill({ customer: data.customer_name, items: data.item, total: data.total_amount, paid: Number(data.total_amount || 0) - Number(data.balance ?? 0), due: data.delivery_date }, todayIst())} />
        </section>

        {/* Save Error Banner */}
        {saveError && (
          <div className="p-4 bg-red-950/60 border border-red-500/50 rounded-xl space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-red-400 font-bold text-sm">{gt.saveFailed}</span>
            </div>
            <p className="text-xs text-red-200">{saveError.message}</p>
            {pendingDecision && (
              <button
                onClick={() => sendDecision(pendingDecision, true)}
                data-voice="guest-retry"
                className="mt-2 px-3 py-1.5 bg-red-800 hover:bg-red-700 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
              >
                {gt.saveFailedRetry}
              </button>
            )}
          </div>
        )}

        {/* Existing Response Notice */}
        {customerDecision && status !== 'done' && (
          <div className="p-3 bg-zinc-900 border border-zinc-700 rounded-lg text-xs text-zinc-300 flex items-center justify-between">
            <span>{gt.prevAnswer} <strong className="text-white">{customerDecision === 'haan' ? (lang === 'en' ? 'Yes (correct)' : 'हाँ (सही है)') : (lang === 'en' ? 'No (wrong)' : 'नहीं (गलत है)')}</strong></span>
            <span className="text-xs text-gray-400">{gt.changeAnswer}</span>
          </div>
        )}

        {/* Consent / Info Notice */}
        <div className="p-3 bg-blue-950/40 border border-blue-800/40 rounded-lg text-xs text-blue-300 flex items-center space-x-2">
          <span className="shrink-0"><Icon name="info" size={14} /></span>
          <span>{gt.consent}</span>
        </div>

        {/* Mic unavailable warning */}
        {micUnavailable && (
          <div className="p-2 bg-amber-950/40 border border-amber-800/40 rounded text-xs text-amber-300">
            {gt.micDenied}
          </div>
        )}

        {/* The red dot while the customer's voice is being recorded (it stops at the answer, or after 90 s) */}
        {recording && status !== 'done' && (
          <div data-testid="guest-recording" role="status" aria-live="polite" className="flex items-center justify-center gap-2 text-xs font-semibold text-rose-300">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
            <span>{gt.recording} {mmss(recSecs)}</span>
          </div>
        )}

        {/* Voice control start button */}
        {status === 'idle' && (
          <button
            onClick={startVoiceInteraction}
            data-voice="guest-voice-start"
            className="w-full py-3.5 rounded-xl bg-[#e94560] hover:bg-[#d63447] text-white font-bold text-sm shadow-lg transition flex items-center justify-center gap-2"
          >
            <Icon name="mic" size={16} />
            <span>{gt.voiceStart}</span>
          </button>
        )}

        {status === 'speaking_summary' && (
          <div className="p-3 bg-[#1a1a2e] border border-[#0f3460] rounded-xl text-center text-xs text-[#e94560] animate-pulse">
            {gt.speakingSummary}
          </div>
        )}

        {(status === 'listening' || classifying) && (
          <div className="p-3 bg-[#1a1a2e] border border-emerald-500/40 rounded-xl text-center space-y-1.5">
            <div className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping mr-2" />
            <span className="text-xs text-emerald-300 font-bold">{gt.listening}</span>
            {canHear
              ? <p className="text-xs text-gray-400">{gt.sayYesNo}<br /><span className="text-gray-500">{gt.orTap}</span></p>
              : <p className="text-xs text-amber-200" data-testid="guest-tap-hint">{gt.sayThenTap}</p>}
            {transcript && <p className="text-xs text-amber-300 italic">"{transcript}"</p>}
          </div>
        )}

        {status === 'submitting' && (
          <div className="p-3 bg-[#1a1a2e] rounded-xl text-center text-xs text-gray-400 animate-pulse">
            {gt.submitting}
          </div>
        )}

        {/* Decision buttons (always accessible without mic) */}
        {status !== 'done' && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              onClick={() => sendDecision('haan')}
              disabled={status === 'submitting' || classifying}
              data-voice="confirm-yes"
              className="py-3 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow transition"
            >
              {gt.yesBtn}
            </button>
            <button
              onClick={() => sendDecision('nahi')}
              disabled={status === 'submitting' || classifying}
              data-voice="confirm-no"
              className="py-3 bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow transition"
            >
              {gt.noBtn}
            </button>
          </div>
        )}

        {/* Done / Success State */}
        {status === 'done' && (
          <div className="p-5 rounded-xl bg-emerald-950/40 border border-emerald-500/50 text-center space-y-2" data-testid="guest-done">
            <div className="text-2xl">✓</div>
            <h3 className="text-emerald-400 font-bold text-base">
              {customerDecision === 'haan' ? gt.doneYes : gt.doneNo}
            </h3>
            <p className="text-xs text-gray-300">
              {customerDecision === 'haan' ? gt.statusBoth : gt.statusDispute}
            </p>
            {hasAudio && (
              <p className="text-xs text-emerald-200" data-testid="guest-voice-saved">{gt.voiceSaved}</p>
            )}
            {!hasAudio && (
              <p className="text-xs text-zinc-400 bg-zinc-900/60 py-1 px-2 rounded inline-block">
                {gt.noAudioSaved}
              </p>
            )}
            {savedAudioSha && (
              <p className="text-xs font-mono text-emerald-300 mt-2 bg-emerald-900/40 py-1 px-2 rounded">
                {gt.auditHash} {savedAudioSha.slice(0, 16)}...
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
