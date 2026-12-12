import React from 'react';
import type { SessionState } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

interface MicOrbProps {
  state: SessionState;
  onClick: () => void;
}

export const MicOrb: React.FC<MicOrbProps> = ({ state, onClick }) => {
  return (
    <div className="flex flex-col items-center justify-center my-6">
      <button
        onClick={onClick}
        aria-label={tx("Microphone Control")}
        data-voice="global-mic"
        className={`relative w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300 focus:outline-none focus:ring-4 focus:ring-[#e94560]/40 ${
          state === 'LISTENING'
            ? 'bg-[#2ecc71] shadow-[0_0_30px_rgba(46,204,113,0.6)] scale-105'
            : state === 'SPEAKING'
            ? 'bg-[#e94560] shadow-[0_0_30px_rgba(233,69,96,0.6)] scale-105'
            : state === 'THINKING'
            ? 'bg-[#f39c12] shadow-[0_0_20px_rgba(243,156,18,0.5)]'
            : 'bg-[#0f3460] hover:bg-[#1f4068] shadow-md'
        }`}
      >
        {/* Animated wave rings when active */}
        {state === 'LISTENING' && (
          <span className="absolute inset-0 rounded-full border-2 border-[#2ecc71] animate-ping opacity-75" />
        )}
        {state === 'SPEAKING' && (
          <span className="absolute inset-0 rounded-full border-2 border-[#e94560] animate-ping opacity-75" />
        )}

        {/* Microphone SVG icon */}
        <svg
          className="w-10 h-10 text-white z-10"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 02-3-3V5a3 3 0 116 0v6a3 3 0 02-3 3z"
          />
        </svg>
      </button>

      <span className="mt-3 text-xs tracking-wider uppercase text-gray-400 font-semibold">
        {state === 'IDLE' ? 'Tap mic or press Ctrl+Space' : state}
      </span>
    </div>
  );
};
