import React from 'react';
import type { PartialDraftResult } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

interface LiveDraftCardProps {
  draft: PartialDraftResult | null;
}

export const LiveDraftCard: React.FC<LiveDraftCardProps> = ({ draft }) => {
  if (!draft || !draft.fields || Object.keys(draft.fields).length === 0) return null;

  const { fields, stable } = draft;
  const hasAnyField = Boolean(
    fields.customer?.value ||
    fields.total?.value ||
    fields.advance?.value ||
    fields.balance?.value ||
    fields.due?.value
  );

  if (!hasAnyField) return null;

  return (
    <div
      className="fixed z-[46] max-w-[560px] w-[90%] bg-[#FFFFFF] text-[#0A0A0A] rounded-[2px] p-6 shadow-2xl transition-all duration-300 border border-gray-300"
      style={{
        bottom: 'calc(var(--pill-space, 96px) + 8px)',
        maxHeight: 'calc(100vh - var(--pill-space, 96px) - 96px)',
        overflowY: 'auto',
        left: '50%',
        transform: 'translateX(-50%)',
      }}
    >
      {/* Header */}
      <div className="flex justify-between items-center mb-4 pb-2 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <span className="text-xs uppercase font-mono tracking-wider font-semibold text-[#111]">
            {tx("Draft, abhi save nahi hua")}
          </span>
        </div>
        <span className="text-xs font-mono text-[#777]">
          {stable ? 'Stable understanding' : 'Listening & parsing live...'}
        </span>
      </div>

      {/* Field Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-4">
        {/* Customer */}
        {fields.customer && (
          <div className={`transition-opacity duration-200 ${fields.customer.locked ? 'opacity-100 font-medium' : 'opacity-50'}`}>
            <span className="text-xs font-mono uppercase text-[#666] block">{tx("Customer")}</span>
            <span className="text-base text-[#0A0A0A] font-semibold">{fields.customer.value}</span>
            <span className="text-xs font-mono text-[#888] block">{fields.customer.locked ? '● locked' : '○ unconfirmed'}</span>
          </div>
        )}

        {/* Item (if any) */}
        {fields.item && (
          <div className={`transition-opacity duration-200 ${fields.item.locked ? 'opacity-100 font-medium' : 'opacity-50'}`}>
            <span className="text-xs font-mono uppercase text-[#666] block">{tx("Item / Item")}</span>
            <span className="text-base text-[#0A0A0A]">{fields.item.value}</span>
          </div>
        )}

        {/* Total */}
        {fields.total && (
          <div className={`transition-opacity duration-200 ${fields.total.locked ? 'opacity-100 font-medium' : 'opacity-50'}`}>
            <span className="text-xs font-mono uppercase text-[#666] block">{tx("Total Amount")}</span>
            <span className="text-base text-[#0A0A0A] font-semibold font-mono">₹{fields.total.value.toLocaleString('en-IN')}</span>
            <span className="text-xs font-mono text-[#888] block">{fields.total.locked ? '● locked' : '○ streaming'}</span>
          </div>
        )}

        {/* Advance */}
        {fields.advance && (
          <div className={`transition-opacity duration-200 ${fields.advance.locked ? 'opacity-100 font-medium' : 'opacity-50'}`}>
            <span className="text-xs font-mono uppercase text-[#666] block">{tx("Advance Paid")}</span>
            <span className="text-base text-[#0A0A0A] font-semibold font-mono">₹{fields.advance.value.toLocaleString('en-IN')}</span>
            <span className="text-xs font-mono text-[#888] block">{fields.advance.locked ? '● locked' : '○ streaming'}</span>
          </div>
        )}

        {/* Balance (computed) */}
        {fields.balance && (
          <div className={`transition-opacity duration-200 ${fields.balance.locked ? 'opacity-100 font-medium' : 'opacity-50'}`}>
            <span className="text-xs font-mono uppercase text-[#666] block">{tx("Baaki (Balance)")}</span>
            <span className="text-base text-[#B91C1C] font-semibold font-mono">₹{fields.balance.value.toLocaleString('en-IN')}</span>
            <span className="text-xs font-mono text-[#888] block">{fields.balance.locked ? '● calculated' : '○ preview'}</span>
          </div>
        )}

        {/* Due Date */}
        {fields.due && (
          <div className={`transition-opacity duration-200 ${fields.due.locked ? 'opacity-100 font-medium' : 'opacity-50'}`}>
            <span className="text-xs font-mono uppercase text-[#666] block">{tx("Tareekh (Due)")}</span>
            <span className="text-base text-[#0A0A0A] font-mono">{fields.due.value}</span>
            <span className="text-xs font-mono text-[#888] block">{fields.due.locked ? '● locked' : '○ streaming'}</span>
          </div>
        )}
      </div>

      {/* Real-time hint */}
      <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-[#666] font-mono">
        <span>{tx("Bolte rahiye... 700ms silence ya \"bas\" bolne par proposal banega.")}</span>
        <span className="text-xs bg-gray-100 px-1.5 py-0.5 rounded text-gray-700">{tx("Live Interim")}</span>
      </div>
    </div>
  );
};
