// client/modules/VisualPromise.tsx — design and spec agreements. A list of spec cards on the left, the chosen one on the
// right (its fields, revision, whether the customer agreed, its order). Stacks in the narrow panel. Voice hints are in "?".
import React, { useCallback, useEffect, useState } from 'react';
import { linkUi, tx } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip, Facts } from '../ui/Page';

type Spec = { id: number; title?: string; status?: string; current_revision?: number; fields?: Record<string, unknown>; commitment_id?: number | null; customer_name?: string | null; created_at?: string };

export const VisualPromise: React.FC<{ language?: string; onOpenOrder?: (id: number) => void }> = ({ language, onOpenOrder }) => {
  const [specs, setSpecs] = useState<Spec[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pick, setPick] = useState<number | null>(null);

  const refresh = useCallback(() => {
    fetch('/api/specs').then((r) => r.json()).then((d) => { setSpecs(Array.isArray(d) ? d : []); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  const chosen = specs.find((s) => s.id === pick) || specs[0] || null;
  const agreed = specs.filter((s) => s.status === 'agreed').length;
  const linked = specs.filter((s) => s.commitment_id).length;
  const statusChip = (s: Spec) => <Chip tone={s.status === 'agreed' ? 'ok' : 'wait'}>{s.status === 'agreed' ? tx('Grahak ne maana') : tx('Pushti baaki')}</Chip>;

  return (
    <div className="zb-page" data-testid="visual-promise-page">
      <PageHead title="Visual Promise" sub={tx('Kaam shuru karne se pehle colour, cut, aur finish par grahak se aawaz dwara pushti.')} />
      <Metrics testid="vp-metrics" items={[
        { label: tx('Spec card'), value: specs.length },
        { label: tx('Grahak ne maana'), value: agreed, tone: agreed ? 'ok' : undefined },
        { label: tx('Pushti baaki'), value: specs.length - agreed, tone: specs.length - agreed ? 'wait' : undefined },
        { label: tx('Order se jude'), value: linked },
      ]} />

      {loaded && specs.length === 0 ? (
        <Empty testid="vp-empty">{tx('Koi specification card abhi exist nahi karta. Boliye: "Kurte ka collar round, sleeve full, colour blue"')}</Empty>
      ) : (
        <div className="zb-split">
          <div className="zb-compact" style={{ display: 'flex' }} data-testid="vp-list">
            {specs.map((s) => (
              <button key={s.id} type="button" className={`zb-crow ${chosen?.id === s.id ? 'zb-crow-on' : ''}`} data-voice="vp-pick" aria-pressed={chosen?.id === s.id} onClick={() => setPick(s.id)}>
                <span className="zb-c1 font-medium">{s.title || tx('Spec card')}</span>
                <span className="zb-c2">{statusChip(s)}</span>
                <span className="zb-c3">{s.customer_name || linkUi(language, 'notLinked')}</span>
                <span className="zb-c4 text-gray-400">{tx('Badlav')} {s.current_revision ?? 1}</span>
              </button>
            ))}
          </div>
          {chosen && (
            <section className="zb-card" data-testid="vp-detail">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-white">{chosen.title || tx('Spec card')}</h3>
                {statusChip(chosen)}
              </div>
              <Facts rows={[
                ...Object.entries(chosen.fields || {}).map(([k, v]) => [<span className="capitalize">{k}</span>, <span className="capitalize text-white">{String(v)}</span>] as [React.ReactNode, React.ReactNode]),
                [tx('Badlav'), String(chosen.current_revision ?? 1)],
                [linkUi(language, 'orderOf'), chosen.commitment_id ? (chosen.customer_name || `#${chosen.commitment_id}`) : linkUi(language, 'notLinked')],
              ]} />
              {chosen.commitment_id ? (
                <div className="zb-actions">
                  <button type="button" onClick={() => onOpenOrder?.(Number(chosen.commitment_id))} data-voice="vp-open-order" className="zb-btn">{linkUi(language, 'openOrder')} →</button>
                  {/* the customer link lives on the order: the owner sends it from there (one tap in WhatsApp) */}
                  <button type="button" onClick={() => onOpenOrder?.(Number(chosen.commitment_id))} data-voice="vp-share" className="zb-btn">{tx('Spec Bhejo (Share Link)')}</button>
                </div>
              ) : null}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
