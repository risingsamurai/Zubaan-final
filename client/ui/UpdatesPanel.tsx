// client/ui/UpdatesPanel.tsx — the Updates panel: the same at-most-5 items the voice said (code-made, read-only),
// shown only after the owner asks (voice or the top-bar button). A tap opens the place to act on it.
import React from 'react';
import { tx } from '@zubaan/shared';
import { SideSheet } from './Page';
import { Icon } from './Icon';

export interface UpdatesView {
  items: Array<{ kind: string; count: number; text: string; module: string; filter?: { tab?: string; status?: string } }>;
  all_clear: boolean;
  checked_at: string;
}

const ICON: Record<string, string> = { overdue: 'alert', due_soon: 'clock', at_risk: 'alert', confirm: 'check', inbox: 'info' };

export const UpdatesPanel: React.FC<{ view: UpdatesView | null; onClose: () => void; onOpen: (item: UpdatesView['items'][number]) => void }> = ({ view, onClose, onOpen }) => (
  <SideSheet open={!!view} title={tx('Aaj ka update')} onClose={onClose} testid="updates-panel">
    {view && (
      <div className="flex flex-col gap-3">
        {view.all_clear ? (
          <div data-testid="updates-all-clear" className="rounded-lg border border-emerald-700/50 bg-emerald-900/20 p-4 text-emerald-200 flex items-center gap-3">
            <Icon name="check" size={20} />
            <div>
              <div className="font-semibold">{tx('Sab theek hai')}</div>
              <div className="text-sm opacity-80">{tx('Kuch bhi aapka intezaar nahi kar raha.')}</div>
            </div>
          </div>
        ) : view.items.map((it) => (
          <button key={it.kind} type="button" data-voice={`up-item-${it.kind}`} data-testid={`up-item-${it.kind}`} onClick={() => onOpen(it)}
            className="text-left rounded-lg border border-[#2a2a2a] bg-[#141414] hover:bg-[#1c1c1c] p-3 flex items-start gap-3 transition">
            <span className={it.kind === 'overdue' || it.kind === 'at_risk' ? 'text-amber-400 mt-0.5' : 'text-sky-300 mt-0.5'}><Icon name={ICON[it.kind] || 'info'} size={18} /></span>
            <span className="flex-1">{it.text}</span>
            <span className="text-xs opacity-60 whitespace-nowrap mt-0.5">{tx('Kholo')} →</span>
          </button>
        ))}
        <div className="text-xs opacity-60" data-testid="updates-checked">{tx('Abhi jaancha')}: {new Date(view.checked_at).toLocaleTimeString()}</div>
      </div>
    )}
  </SideSheet>
);
