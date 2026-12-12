// client/ui/MemoryCard.tsx — what Zubaan remembers, in the Command Center's right column under the Live Brain.
// In the page flow (never floating): collapsed it is one chip "Memory · 3"; open it shows at most 3 one-line rows.
// Opens on the chip, on "what do you remember" (memory_list → a memory visual), closes on the chip / "hide memory",
// and closes by itself when a new command starts. Read only here: "Forget" only asks the server for a memory.forget
// PROPOSAL; the entry is removed after the owner's "haan" through the existing gate. Memory only suggests or finds.
import React, { useCallback, useEffect, useState } from 'react';
import { memoryUi, type MemoryUiKey } from '@zubaan/shared';
import { Icon } from './Icon.js';
import { useDataChanged } from '../voice/dataChanged.js';

export const PRESENT_PROPOSAL_EVENT = 'zubaan:present-proposal';
const COMMAND_EVENT = 'zubaan:command-event';

interface MemoryRow { id: number; kind: string; subject: string; value: string; source: 'learned' | 'told'; evidence_count: number }

const KIND: Record<string, MemoryUiKey> = { customer_alias: 'nickname', usual_item: 'usual', habit: 'habit', preference: 'likes', note: 'note' };
// the two habit lines code writes (server/memory.ts) are shown in the app language; other text is shown as stored
const LEARNED_VALUE: Record<string, MemoryUiKey> = { 'regular customer': 'regular', 'usually pays an advance': 'paysAdvance' };

export const MemoryCard: React.FC<{ language: string }> = ({ language }) => {
  const M = (k: MemoryUiKey, n?: number) => memoryUi(language, k, { n });
  const [rows, setRows] = useState<MemoryRow[]>([]);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    fetch('/api/memory?owner_id=1').then((r) => r.json()).then((d) => setRows(Array.isArray(d.items) ? d.items : [])).catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);
  useDataChanged(load);

  // voice: "what do you remember" opens it; any other new command closes it
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (d.type === 'visual' && d.visual?.topic === 'memory') { setOpen(true); load(); }
      else if (d.type === 'tool-start' && String(d.name || '').startsWith('memory_')) setOpen(true);
      else if (d.type === 'owner-line' || d.type === 'tool-start') setOpen(false);
    };
    window.addEventListener(COMMAND_EVENT, on);
    return () => window.removeEventListener(COMMAND_EVENT, on);
  }, [load]);

  const forget = async (id: number) => {
    setErr('');
    try {
      const r = await fetch('/api/memory/forget-proposal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner_id: 1, id, language }) });
      const d = await r.json();
      if (!r.ok || !d.proposal) { setErr(d.message || M('errAsk')); return; }
      window.dispatchEvent(new CustomEvent(PRESENT_PROPOSAL_EVENT, { detail: d.proposal }));
    } catch {
      setErr(M('errServer'));
    }
  };

  return (
    <section className="zc-memory" data-testid="command-memory" data-open={open ? '1' : '0'} aria-label={M('title')}>
      <div className="zc-mchip-line">
        <button type="button" className="zc-mchip" data-voice="cmd-memory-toggle" data-testid="memory-toggle" aria-expanded={open}
          title={open ? M('hide') : M('show')} onClick={() => setOpen((o) => !o)}>
          <Icon name="brain" size={13} />
          <span>{M('title')} · {rows.length}</span>
          <Icon name="arrowLeft" size={10} className={`zc-mchev ${open ? 'zc-mchev-open' : ''}`} />
        </button>
        {open && <span className="zc-mnote">{M('suggestOnly')}</span>}
      </div>
      {open && (rows.length === 0
        ? <p className="zc-mempty">{M('empty')}</p>
        : (
          <ul className="zc-mlist">
            {rows.slice(0, 3).map((m) => ({ ...m, value: m.source === 'learned' && LEARNED_VALUE[m.value] ? M(LEARNED_VALUE[m.value]) : m.value })).map((m) => (
              <li key={m.id} data-testid="memory-item" data-source={m.source} data-kind={m.kind}>
                <span className="zc-mkind">{M(KIND[m.kind] || 'note')}</span>
                <span className="zc-mtext" title={`${m.subject} ${m.value}`}><b>{m.subject}</b> {m.value}</span>
                <span className="zc-msrc">{m.source === 'told' ? M('told') : M('learned', m.evidence_count)}</span>
                <button type="button" className="zc-mforget" data-voice={`cmd-memory-forget-${m.id}`} data-testid="memory-forget"
                  title={M('forget')} aria-label={`${M('forget')}: ${m.subject} ${m.value}`} onClick={() => void forget(m.id)}>
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
        ))}
      {err && <p className="zc-mempty" role="alert">{err}</p>}
    </section>
  );
};
