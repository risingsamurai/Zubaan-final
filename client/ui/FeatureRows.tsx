// client/ui/FeatureRows.tsx — Home: one long row per feature (the /0.x row style), working features first, then the
// ones in progress (muted, IN PROGRESS). Each row shows a real number from /api/stats (a DB count) or nothing.
// Rows open by click and by voice: each row is home-feature-<id>; rows of a module screen also have a small Open button
// with the module's nav-<screen> id (the id the old Intelligence Layer rows had).
import React, { useState } from 'react';
import { HOME_ROW_STAT, homeRows, sayExample, tx, type HomeFeature } from '@zubaan/shared';
import { Icon } from './Icon.js';

/** the module screens the old Intelligence Layer rows opened (their nav-<screen> ids move here) */
const NAV_ID: Record<string, string> = {
  ledger: 'promise-ledger', chainmind: 'chainmind', futuresight: 'futuresight', visual: 'visual-promise',
  dispute: 'dispute-twin', 'service-dna': 'service-dna', 'daily-hisaab': 'daily-hisaab', baatcheet: 'baatchet',
};

interface Props {
  stats: Record<string, any>;
  language: string;
  highlightedRowId?: string | null;
  onOpen: (f: HomeFeature) => void;
}

function statOf(f: HomeFeature, stats: Record<string, any>, en: boolean): { value: string; unit: string } | null {
  const m = HOME_ROW_STAT[f.id];
  if (!m) return null;
  const raw = m.key.split('.').reduce<any>((o, k) => (o == null ? undefined : o[k]), stats);
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  const v = Number(raw);
  return { value: m.money ? `₹${v.toLocaleString('en-IN')}` : v.toLocaleString('en-IN'), unit: en ? m.unit.en : m.unit.hi };
}

export const FeatureRows: React.FC<Props> = ({ stats, language, highlightedRowId, onOpen }) => {
  const [hover, setHover] = useState<string | null>(null);
  const en = String(language).startsWith('en');
  const rows = homeRows();
  const working = rows.filter((f) => f.status === 'working').length;
  return (
    <section className="border-t border-[#1F1F1F]" data-testid="home-features">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-8 md:px-12">
        <h2 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">{tx('Saare features')}</h2>
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-[#8A8A8A]">{working} {en ? 'working' : 'chal rahe'} · {rows.length - working} {en ? 'in progress' : 'jaari'}</span>
      </div>
      <div className="divide-y divide-[#1F1F1F]">
        {rows.map((f, i) => {
          const ready = f.status === 'working';
          const nav = NAV_ID[f.id];
          const canOpen = ready && Boolean(f.screen);
          const sel = canOpen && (hover === f.id || (nav && highlightedRowId === nav));
          const st = statOf(f, stats, en);
          const open = () => { if (canOpen) onOpen(f); };
          return (
            <div key={f.id} role="link" tabIndex={0} aria-disabled={!canOpen}
              data-voice={`home-feature-${f.id}`}
              data-testid="home-feature-row" data-feature={f.id} data-status={ready ? 'working' : 'progress'}
              onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') open(); }}
              onMouseEnter={() => setHover(f.id)} onMouseLeave={() => setHover(null)}
              className={`zr-row grid select-none items-center gap-x-6 gap-y-2 px-6 py-5 transition-colors duration-200 md:px-12 ${canOpen ? 'cursor-pointer' : 'cursor-default'} ${sel ? 'bg-[#F8F8F8] text-[#0A0A0A]' : 'bg-[#0A0A0A] text-[#FAFAFA]'} ${ready ? '' : 'zr-muted'}`}>
              <span className={`font-mono text-xs ${sel ? 'text-[#555]' : 'text-[#8A8A8A]'}`}>/0.{i + 1}</span>
              <div className="flex min-w-0 items-center gap-3">
                <span className={sel ? 'text-[#0A0A0A]' : ready ? 'text-[var(--z-accent,#2DD4BF)]' : 'text-[#8A8A8A]'}><Icon name={f.icon} size={20} /></span>
                <h3 className="text-xl font-normal tracking-tight">{tx(f.name)}</h3>
                {!ready && <span className="zr-wip">IN PROGRESS</span>}
              </div>
              <div className="min-w-0">
                <p className={`text-sm leading-relaxed ${sel ? 'text-[#555]' : 'text-[#9A9A9A]'}`}>{en ? f.line.en : f.line.hi}</p>
                {f.say && f.say !== '–' && <p className={`mt-1 font-mono text-xs ${sel ? 'text-[#666]' : 'text-[#7A7A7A]'}`}><Icon name="mic" size={11} className="mr-1 inline" />“{sayExample(f.say, language)}”</p>}
              </div>
              <div className="zr-stat flex items-center justify-end gap-4">
                {st && (
                  <span className="flex flex-col items-end" data-testid="home-row-stat">
                    <span className={`text-2xl font-light leading-none tracking-tight ${sel ? 'text-[#0A0A0A]' : 'text-[#D4D4D4]'}`}>{st.value}</span>
                    <span className={`mt-1 font-mono text-[11px] uppercase tracking-wider ${sel ? 'text-[#555]' : 'text-[#8A8A8A]'}`}>{st.unit}</span>
                  </span>
                )}
                {nav && (
                  <button type="button" data-voice={`nav-${nav}`} onClick={(e) => { e.stopPropagation(); open(); }}
                    className={`zc-ghost zc-ghost-sm ${sel ? '!border-black/20 !text-black' : ''}`} aria-label={`${tx('Kholo')} ${tx(f.name)}`}>
                    {tx('Kholo')}<Icon name="arrowLeft" size={12} className="rotate-180" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
