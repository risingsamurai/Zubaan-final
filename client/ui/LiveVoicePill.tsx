// client/ui/LiveVoicePill.tsx — the bottom voice pill ("LISTENING · mic · END"), shared by every
// screen that runs the owner's voice session. Same look as ChalkTalk's pill (VOICE_WORKFLOW.md §4),
// with Zubaan's five states. It has no position of its own: the parent places it (fixed at the bottom
// of the main app, or under a mascot/illustration elsewhere).
import React, { useEffect, useState } from 'react';
import { tx, getUiLang, type PillState } from '@zubaan/shared';

export interface LiveVoicePillProps {
  /** 'off': no session yet (Command Center keeps the pill on screen; the mic button starts one). */
  state: PillState | 'off';
  /** 0..1, from the live mic (bars move only while listening). */
  micLevel?: number;
  micMuted?: boolean;
  /** 'live' = Gemini voice, 'browser' = device voice fallback, 'connecting' while Gemini starts. */
  engine?: 'live' | 'browser' | 'connecting' | 'reconnecting' | 'off';
  onToggleMic?: () => void;
  onEnd?: () => void;
  /** Instead of micLevel: a source the pill subscribes to (keeps the parent from re-rendering per frame). */
  micLevelSource?: { subscribeMicLevel: (fn: (level: number) => void) => () => void } | null;
  /** Command Center only: input → reply language tag, e.g. "HI → TA". */
  langTag?: string;
  /** Command Center only: engine wording ("OFFLINE · browser voice", "switching…"). */
  engineLabel?: string;
  /** ✕ (was the old bottom bar's cancel): shown while listening or waiting for "haan". Same handler as before. */
  onCancel?: () => void;
  /** ✓ (was the old bottom bar's confirm): shown only while a write waits for "haan". Same handler as before. */
  onConfirm?: () => void;
  /** A mode that has the floor names itself here instead of the state word (e.g. "INTERPRETER · HI ⇄ TA"). */
  labelOverride?: string;
}

type PillLook = PillState | 'off' | 'reconnecting' | 'muted';
/** State words in the ONE app language (UPPERCASE on screen). kn, mr: unreviewed translations. */
const LABELS: Record<'en' | 'hi' | 'kn' | 'mr', Record<PillLook, string>> = {
  en: { off: 'Offline', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', 'waiting-haan': 'Waiting for yes', ended: 'Session ended', reconnecting: 'Reconnecting', muted: 'Muted' },
  hi: { off: 'ऑफ़लाइन', listening: 'सुन रही हूँ', thinking: 'सोच रही हूँ', speaking: 'बोल रही हूँ', 'waiting-haan': 'हाँ का इंतज़ार', ended: 'सत्र ख़त्म', reconnecting: 'फिर से जोड़ रही हूँ', muted: 'माइक बंद' },
  kn: { off: 'ಆಫ್‌ಲೈನ್', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ', thinking: 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ', speaking: 'ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ', 'waiting-haan': 'ಹೌದು ಎನ್ನಲು ಕಾಯುತ್ತಿದೆ', ended: 'ಮುಗಿಯಿತು', reconnecting: 'ಮತ್ತೆ ಜೋಡಿಸುತ್ತಿದೆ', muted: 'ಮೈಕ್ ಬಂದ್' },
  mr: { off: 'ऑफलाइन', listening: 'ऐकत आहे', thinking: 'विचार करत आहे', speaking: 'बोलत आहे', 'waiting-haan': 'होकाराची वाट', ended: 'सत्र संपले', reconnecting: 'पुन्हा जोडत आहे', muted: 'माइक बंद' },
};
const BTN: Record<'en' | 'hi' | 'kn' | 'mr', { end: string; mute: string; unmute: string; cancel: string; confirm: string }> = {
  en: { end: 'End', mute: 'Mute the mic', unmute: 'Turn the mic on', cancel: 'Cancel', confirm: 'Confirm' },
  hi: { end: 'बंद', mute: 'माइक बंद करो', unmute: 'माइक चालू करो', cancel: 'रद्द', confirm: 'पक्का' },
  kn: { end: 'ಮುಗಿಸಿ', mute: 'ಮೈಕ್ ಬಂದ್', unmute: 'ಮೈಕ್ ಆನ್', cancel: 'ರದ್ದು', confirm: 'ಖಚಿತ' },
  mr: { end: 'बंद', mute: 'माइक बंद करा', unmute: 'माइक चालू करा', cancel: 'रद्द', confirm: 'पक्के' },
};

const DOT: Record<PillLook, string> = {
  off: 'bg-[#64748B]',
  listening: 'bg-[#FF5D22]',
  thinking: 'bg-white/70 animate-pulse',
  speaking: 'bg-[#4ADE80]',
  'waiting-haan': 'bg-[#F5B841]',
  ended: 'bg-[#64748B]',
  reconnecting: 'bg-[#F5B841]',
  muted: 'bg-[#64748B]',
};

export const LiveVoicePill: React.FC<LiveVoicePillProps> = ({ state, micLevel: micLevelProp = 0, micMuted = false, engine = 'off', onToggleMic, onEnd, micLevelSource, langTag, engineLabel, onCancel, onConfirm, labelOverride }) => {
  const [subscribedLevel, setSubscribedLevel] = useState(0);
  useEffect(() => {
    if (!micLevelSource) return;
    let last = -1;
    return micLevelSource.subscribeMicLevel((l) => {
      const q = Math.round(l * 10) / 10; // re-render only when the meter would change
      if (q !== last) { last = q; setSubscribedLevel(q); }
    });
  }, [micLevelSource]);
  const micLevel = micLevelSource ? subscribedLevel : micLevelProp;
  const ui = (getUiLang() as 'en' | 'hi' | 'kn' | 'mr') || 'en';
  const L = LABELS[ui] || LABELS.en; const B = BTN[ui] || BTN.en;
  const look: PillLook = engine === 'reconnecting' && state !== 'ended' ? 'reconnecting' : micMuted && (state === 'listening' || state === 'waiting-haan') ? 'muted' : state;
  // a mode that has the floor (the counter interpreter) names itself instead of the plain state word
  const label = labelOverride && look !== 'reconnecting' && look !== 'muted' && state !== 'ended' && state !== 'off' && state !== 'waiting-haan' ? labelOverride : L[look];
  const dot = DOT[look];
  const engineText = engineLabel || (engine === 'live' ? tx('Gemini awaaz') : engine === 'browser' ? tx('Browser awaaz') : engine === 'connecting' ? tx('Jod rahi hoon') : '');

  return (
    <div
      data-pill-state={state}
      data-pill-engine={engine}
      role="status"
      aria-live="polite"
      data-pill-look={look}
      className="inline-flex h-11 items-center gap-2.5 rounded-full border border-white/10 bg-[#0B0D10] pl-4 pr-1.5 text-white shadow-[0_8px_24px_rgba(0,0,0,.45)] select-none"
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} data-testid="pill-dot" />
      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] whitespace-nowrap" data-testid="pill-label">{label}</span>
      {look === 'reconnecting' && <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300/30 border-t-amber-300 motion-reduce:animate-none" aria-hidden="true" />}
      {langTag && <span data-testid="pill-lang" className={`font-mono text-xs uppercase tracking-wider text-sky-300 whitespace-nowrap ${langTag.length > 6 ? "hidden sm:inline" : ""}`}>{langTag}</span>}

      {state === 'listening' && !micMuted && (
        <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true" data-testid="pill-bars" data-level={micLevel.toFixed(1)}>
          {/* level meter: five bars from the REAL mic level (orange with sound, dim grey when quiet) */}
          {[0.06, 0.18, 0.32, 0.5, 0.72].map((thresh, i) => (
            <span key={i} className={`w-[3px] rounded-[1px] transition-all ${micLevel >= thresh ? 'h-3 bg-[#FF5D22]' : 'h-1 bg-white/25'}`} />
          ))}
        </span>
      )}
      {state === 'thinking' && (
        <span className="inline-flex items-center gap-[3px] h-2.5" aria-hidden="true">
          {[0, 150, 300].map((d) => (
            <span key={d} className="h-[3px] w-[3px] rounded-full bg-white/70 animate-pulse motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />
          ))}
        </span>
      )}
      {state === 'speaking' && (
        <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
          {[0, 120, 240, 360].map((d) => (
            <span key={d} className="h-2.5 w-[2.5px] rounded-[1px] bg-[#4ADE80] animate-pulse motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />
          ))}
        </span>
      )}

      {engineText && state !== 'ended' && (
        <span className={`hidden whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] sm:inline ${engine === 'reconnecting' ? 'text-amber-300' : 'text-white/60'}`} data-testid="pill-engine-text">{engineText}</span>
      )}

      {(state === 'listening' || state === 'waiting-haan') && onCancel && (
        <button type="button" onClick={onCancel} data-voice="voice-pill-cancel" aria-label={B.cancel} title={B.cancel}
          className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white focus:outline-none focus:ring-1 focus:ring-white">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      )}
      {state === 'waiting-haan' && onConfirm && (
        <button type="button" onClick={onConfirm} data-voice="voice-pill-confirm" aria-label={B.confirm} title={B.confirm}
          className="p-1 rounded-full bg-[var(--z-wait,#F5B841)] hover:opacity-90 text-black focus:outline-none focus:ring-1 focus:ring-white">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
        </button>
      )}
      {state !== 'ended' && onToggleMic && (
        <button
          type="button"
          onClick={onToggleMic}
          data-voice="voice-pill-mic"
          aria-label={micMuted ? B.unmute : B.mute}
          title={micMuted ? B.unmute : B.mute}
          aria-pressed={micMuted}
          className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full bg-[#2A2F36] text-white hover:bg-[#363C45] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          {micMuted ? (
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 2l20 20M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 11 5.7M12 18v4" />
            </svg>
          ) : (
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v4" />
            </svg>
          )}
        </button>
      )}
      {state !== 'ended' && state !== 'off' && onEnd && (
        <button
          type="button"
          onClick={onEnd}
          data-voice="voice-pill-end"
          aria-label={B.end}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D22] px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#0A0A0A] hover:bg-[#ff7240] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L7.9 9.7M22 2L2 22" />
          </svg>
          {B.end}
        </button>
      )}
    </div>
  );
};
