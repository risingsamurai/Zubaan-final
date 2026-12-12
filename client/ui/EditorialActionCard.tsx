import React, { useEffect, useState } from 'react';
import type { Language } from '@zubaan/shared';
import { t } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

interface EditorialActionCardProps {
  proposal: any | null;
  onConfirm: () => void;
  onReject: () => void;
  language?: Language;
}

export const EditorialActionCard: React.FC<EditorialActionCardProps> = ({
  proposal,
  onConfirm,
  onReject,
  language = 'hi-IN',
}) => {
  const [timeLeft, setTimeLeft] = useState(60);
  const strings = t(language);

  useEffect(() => {
    if (!proposal) return;
    setTimeLeft(60);
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [proposal]);

  if (!proposal) return null;

  const { payload, readback_text } = proposal;
  const isOrder = proposal.kind === 'order.new';
  const isPayment = proposal.kind === 'order.payment';

  return (
    <div
      className="fixed z-[46] max-w-[560px] w-[90%] bg-[#FFFFFF] text-[#0A0A0A] rounded-[2px] p-6 shadow-2xl transition-all duration-300"
      style={{
        bottom: 'calc(var(--pill-space, 96px) + 8px)',
        maxHeight: 'calc(100vh - var(--pill-space, 96px) - 96px)',
        overflowY: 'auto',
        left: '50%',
        transform: 'translateX(-50%)',
      }}
    >
      {/* 60s thin draining countdown bar */}
      <div className="h-[2px] bg-gray-200 w-full mb-4 overflow-hidden">
        <div
          className="h-full bg-[#0A0A0A] transition-all duration-1000"
          style={{ width: `${(timeLeft / 60) * 100}%` }}
        />
      </div>

      <div className="flex justify-between items-center mb-3">
        <span className="text-xs uppercase font-mono tracking-wider text-[#555]">
          {tx("Pushti ke liye")}
        </span>
        <span className="text-xs font-mono text-[#555]">{timeLeft}s</span>
      </div>

      {/* Giant Digits */}
      <div className="my-4">
        {isOrder && payload.total_amount != null && (
          <div>
            <span className="text-xs text-[#555] uppercase block">{tx("Kul")}</span>
            <div className="text-5xl md:text-6xl font-light tracking-tight text-[#0A0A0A]">
              ₹{payload.total_amount.toLocaleString('en-IN')}
            </div>
            <div className="flex gap-6 mt-3 text-sm font-mono">
              <div>
                <span className="text-xs text-[#555] block">{tx("Advance")}:</span>
                <span className="font-bold">₹{Number(payload.advance_paid || 0).toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-xs text-[#555] block">{tx("Baaki")}:</span>
                <span className="font-bold">₹{Number(payload.balance || 0).toLocaleString('en-IN')}</span>
              </div>
              {payload.delivery_date && (
                <div>
                  <span className="text-xs text-[#555] block">{tx("Delivery:")}</span>
                  <span className="font-bold">{payload.delivery_date}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {isPayment && payload.amount != null && (
          <div>
            <span className="text-xs text-[#555] uppercase block">{tx("Payment Received")}</span>
            <div className="text-5xl font-light text-[#0A0A0A]">
              ₹{payload.amount.toLocaleString('en-IN')}
            </div>
          </div>
        )}

        {!isOrder && !isPayment && (
          <div className="text-2xl font-normal text-[#0A0A0A]">
            {payload.customer_name || 'Action Pending'}
          </div>
        )}
      </div>

      {/* Readback Prompt */}
      <p className="text-xs text-[#555] italic mb-6">"{readback_text}"</p>

      {/* Two Plain Text Buttons */}
      <div className="flex justify-end gap-3 pt-3 border-t border-gray-200">
        <button
          onClick={onReject}
          data-voice="confirm-no"
          className="px-5 py-2 rounded-[2px] bg-gray-100 hover:bg-gray-200 text-xs font-medium text-[#0A0A0A] transition"
        >
          {strings.confirmNo}
        </button>
        <button
          onClick={onConfirm}
          data-voice="confirm-yes"
          className="px-6 py-2 rounded-[2px] bg-[#0A0A0A] hover:bg-[#222] text-xs font-medium text-white transition"
        >
          {strings.confirmYes}
        </button>
      </div>
    </div>
  );
};
