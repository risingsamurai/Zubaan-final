// client/ui/TranscriptStrip.tsx — the conversation on every page: a 2-line caption strip (the last two turns, each with
// its speaker and language tag) above the voice pill, a drawer with the whole session's transcript, and — when a write
// waits and the owner's reply was not a clear yes/no — "I heard: …" with big Haan / Nahi buttons (never taken as yes).
import { useEffect, useRef, useState } from 'react';
import { tx } from '@zubaan/shared';
import { subscribeTranscript, transcriptLines, type TranscriptLine } from '../voice/transcript';

const who = (l: TranscriptLine) => (l.who === 'owner' ? tx('Aap') : 'Zubaan');

export function TranscriptStrip({ unclearHeard, onYes, onNo }: { unclearHeard: string | null; onYes: () => void; onNo: () => void }) {
  const [lines, setLines] = useState<TranscriptLine[]>(() => transcriptLines());
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => subscribeTranscript(setLines), []);
  useEffect(() => { if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [open, lines]);
  const last2 = lines.slice(-2);
  return (
    <div className="mb-1.5 flex w-[min(92vw,560px)] flex-col items-center gap-1.5" data-testid="transcript-strip">
      {unclearHeard && (
        <div className="w-full rounded-xl border border-[var(--z-wait,#F5B841)]/60 bg-[#0B0D10] p-2.5 text-white shadow-lg" data-testid="unclear-heard" role="alert">
          <p className="mb-2 text-center text-sm"><span className="text-white/60">{tx('Maine suna')}:</span> “{unclearHeard}” — {tx('Haan ya nahi?')}</p>
          <div className="flex gap-2">
            <button type="button" data-voice="heard-yes" onClick={onYes} className="h-12 flex-1 rounded-lg bg-[#22C55E] text-base font-bold text-black hover:opacity-90">{tx('Haan')}</button>
            <button type="button" data-voice="heard-no" onClick={onNo} className="h-12 flex-1 rounded-lg bg-[#F87171] text-base font-bold text-black hover:opacity-90">{tx('Nahi')}</button>
          </div>
        </div>
      )}
      {last2.length > 0 && (
        <div className="w-full rounded-lg bg-[#0B0D10]/85 px-3 py-1.5 text-xs text-white" data-testid="caption-strip" aria-live="polite">
          {last2.map((l) => (
            <p key={l.id} className={`truncate ${l.final ? '' : 'opacity-70'}`} data-who={l.who} data-final={l.final ? '1' : '0'}>
              <span className={`mr-1 font-bold ${l.who === 'owner' ? 'text-sky-300' : 'text-[#FF8A5B]'}`}>{who(l)}</span>
              {l.lang && <span className="mr-1 font-mono text-[10px] uppercase text-white/50">{l.lang}</span>}
              {l.text}
            </p>
          ))}
        </div>
      )}
      <button type="button" data-voice="transcript-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="rounded-full bg-white/10 px-3 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white/80 hover:bg-white/20">
        {open ? tx('Chhupao') : tx('Poori baatcheet')} ({lines.length})
      </button>
      {open && (
        <ol ref={listRef} data-testid="transcript-drawer" className="max-h-[40vh] w-full overflow-auto rounded-lg border border-white/10 bg-[#0B0D10] p-2 text-sm text-white shadow-lg">
          {lines.length === 0 && <li className="text-white/50">{tx('Abhi koi baat nahi hui')}</li>}
          {lines.map((l) => (
            <li key={l.id} className="py-0.5" data-who={l.who} data-final={l.final ? '1' : '0'}>
              <span className={`mr-1 font-bold ${l.who === 'owner' ? 'text-sky-300' : 'text-[#FF8A5B]'}`}>{who(l)}</span>
              {l.lang && <span className="mr-1 font-mono text-[10px] uppercase text-white/50">{l.lang}</span>}
              <span className={l.final ? '' : 'opacity-70'}>{l.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
