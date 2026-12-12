// client/ui/AnswerCard.tsx — the "Ask your shop" answer: what was said aloud, plus the rows behind it.
// Every number here came from the server (code over the database); nothing is computed in the browser.
// Tap "Kholo" or say "kholo" to open the module; "band karo" or × closes it.
import React from 'react';
import { tx } from '@zubaan/shared';

export interface AskAnswerView {
  kind: 'answer' | 'ambiguous' | 'none';
  tool: string;
  title?: string;
  spoken: string;
  rows?: Array<{ label: string; value: string; commitment_id?: number }>;
  options?: string[];
  screen: string;
  commitment_id?: number;
}

export const AnswerCard: React.FC<{
  answer: AskAnswerView;
  onOpen: () => void;
  onClose: () => void;
  onPick: (option: string) => void;
  onOpenOrder: (id: number) => void;
}> = ({ answer, onOpen, onClose, onPick, onOpenOrder }) => (
  <section
    data-testid="ask-answer"
    data-kind={answer.kind}
    data-tool={answer.tool}
    className="relative mb-6 rounded-lg border border-[#2F2F2F] bg-[#141414] px-4 py-3 text-sm text-zinc-200"
  >
    <button type="button" onClick={onClose} data-voice="ask-close" aria-label={tx('Band karo')}
      className="absolute right-2 top-2 h-6 w-6 rounded-full text-zinc-500 hover:text-white">×</button>
    <div className="text-xs uppercase tracking-wider text-zinc-500">{answer.title || tx(answer.kind === 'ambiguous' ? 'Kaunsa?' : 'Jawab')}</div>
    <p className="mt-1 pr-6 text-base text-white" data-testid="ask-spoken">{answer.spoken}</p>
    {answer.kind === 'ambiguous' && (
      <div className="mt-2 flex flex-wrap gap-2">
        {(answer.options || []).map((o) => (
          <button key={o} type="button" onClick={() => onPick(o)} data-voice="ask-pick"
            className="rounded-full border border-[#3A3A3A] px-3 py-1 text-xs hover:border-zinc-400">{o}</button>
        ))}
      </div>
    )}
    {answer.rows && answer.rows.length > 0 && (
      <ul className="mt-2 divide-y divide-[#222]" data-testid="ask-rows">
        {answer.rows.slice(0, 8).map((r, i) => (
          <li key={`${r.label}-${i}`} className="flex justify-between gap-4 py-1 text-xs">
            {r.commitment_id ? (
              <button type="button" onClick={() => onOpenOrder(r.commitment_id!)} data-voice="ask-row" className="text-left text-zinc-300 hover:text-white underline-offset-2 hover:underline">{r.label}</button>
            ) : <span className="text-zinc-400">{r.label}</span>}
            <span className="tabular-nums text-zinc-200">{r.value}</span>
          </li>
        ))}
      </ul>
    )}
    {answer.kind !== 'ambiguous' && (
      <button type="button" onClick={onOpen} data-voice="ask-open"
        className="mt-3 rounded-md border border-[#3A3A3A] px-3 py-1 text-xs hover:border-zinc-400">{tx('Kholo')}</button>
    )}
  </section>
);
