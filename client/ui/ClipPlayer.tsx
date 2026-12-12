// client/ui/ClipPlayer.tsx — one recording on a Baatcheet slip: play/pause, a waveform drawn from the real audio
// (decoded peaks), the duration, who spoke, when, and the transcript. Owner and customer clips only.
import React, { useEffect, useRef, useState } from 'react';

const BARS = 40;

export function fmtDuration(ms: number | null | undefined): string {
  if (!ms || ms < 0) return '0:00';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Peak per bar (0..1) of a decoded channel. */
export function peaksOf(data: Float32Array, bars = BARS): number[] {
  const out: number[] = [];
  const step = Math.max(1, Math.floor(data.length / bars));
  let max = 0;
  for (let b = 0; b < bars; b++) {
    let p = 0;
    for (let i = b * step; i < Math.min(data.length, (b + 1) * step); i++) { const v = Math.abs(data[i]); if (v > p) p = v; }
    out.push(p);
    if (p > max) max = p;
  }
  return out.map((p) => (max > 0 ? p / max : 0));
}

export const ClipPlayer: React.FC<{
  src: string;
  recordingId: number;
  durationMs?: number | null;
  transcript?: string | null;
  whoLabel: string;
  whenLabel: string;
  labels: { play: string; pause: string; heard: string };
  autoPlay?: boolean;
  onAutoPlayed?: () => void;
}> = ({ src, recordingId, durationMs, transcript, whoLabel, whenLabel, labels, autoPlay, onAutoPlayed }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dur, setDur] = useState<number | null>(durationMs ?? null);
  const [blocked, setBlocked] = useState(false);

  // waveform from the real audio (decoded once); a flat line while it loads or if decoding fails
  useEffect(() => {
    let off = false;
    const AC: typeof AudioContext | undefined = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    fetch(src)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(async (buf) => {
        const ctx = new AC();
        try {
          const audio = await ctx.decodeAudioData(buf);
          if (off) return;
          setPeaks(peaksOf(audio.getChannelData(0)));
          if (!durationMs) setDur(Math.round(audio.duration * 1000));
        } finally { ctx.close().catch(() => {}); }
      })
      .catch(() => { if (!off) setPeaks([]); });
    return () => { off = true; };
  }, [src, durationMs]);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) { a.play().then(() => setBlocked(false)).catch(() => setBlocked(true)); }
    else a.pause();
  };

  useEffect(() => {
    if (!autoPlay) return;
    const a = audioRef.current;
    if (!a) return;
    a.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    a.play().then(() => setBlocked(false)).catch(() => setBlocked(true)); // blocked: the button pulses for one tap
    onAutoPlayed?.();
  }, [autoPlay, onAutoPlayed]);

  const bars = peaks && peaks.length ? peaks : Array.from({ length: BARS }, () => 0.08);
  const done = Math.round(progress * bars.length);
  return (
    <div className="mt-2 rounded-lg bg-black/25 px-2.5 py-2" data-testid="clip-player" data-recording-id={recordingId} data-playing={playing ? '1' : '0'}>
      <div className="flex items-center gap-2">
        <button
          onClick={toggle}
          data-voice="bc-play-audio"
          data-recording-id={recordingId}
          data-tap-here={blocked ? '1' : undefined}
          aria-label={playing ? labels.pause : labels.play}
          className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-sm ${blocked ? 'bg-teal-500 text-black animate-pulse' : 'bg-white/10 text-white hover:bg-white/20'}`}
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <svg viewBox={`0 0 ${bars.length * 4} 24`} className="h-6 flex-1 min-w-0" preserveAspectRatio="none" aria-hidden="true" data-testid="clip-wave">
          {bars.map((p, i) => {
            const h = Math.max(2, Math.round(p * 22));
            return <rect key={i} x={i * 4} y={12 - h / 2} width={2.5} height={h} rx={1} className={i < done ? 'fill-teal-300' : 'fill-white/35'} />;
          })}
        </svg>
        <span className="text-xs tabular-nums text-gray-300 shrink-0" data-testid="clip-duration">{fmtDuration(dur)}</span>
      </div>
      <div className="mt-1 text-xs text-gray-400">{whoLabel} · {whenLabel}</div>
      {transcript ? <div className="mt-0.5 text-xs text-gray-300" data-testid="clip-transcript">{labels.heard} “{transcript}”</div> : null}
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setProgress(0); }}
        onTimeUpdate={(e) => { const a = e.currentTarget; if (a.duration) setProgress(a.currentTime / a.duration); }}
        className="hidden"
      />
    </div>
  );
};
