// client/ui/MiniRobot.tsx — the small floating robot on every page in Gemini-only mode (the Command Center shows the
// big one). It only shows the voice state; it is not a control (no click), so it has no data-voice id.
import React from 'react';

export type MiniRobotState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'waiting' | 'reconnecting' | 'down';

const RING: Record<MiniRobotState, string> = {
  idle: 'border-white/20',
  listening: 'border-[#94A3B8]',
  thinking: 'border-[#F5B841] motion-safe:animate-pulse',
  speaking: 'border-[#4ADE80] motion-safe:animate-pulse',
  waiting: 'border-[#F5B841]',
  reconnecting: 'border-amber-400 motion-safe:animate-pulse',
  down: 'border-red-500',
};

export const MiniRobot: React.FC<{ state: MiniRobotState; label?: string }> = ({ state, label }) => (
  <div className="fixed right-4 z-40 flex items-center gap-2 pointer-events-none" style={{ bottom: 'calc(max(16px, env(safe-area-inset-bottom)) + 4px)' }}
    data-testid="mini-robot" data-state={state} aria-hidden={label ? undefined : true}>
    {label && <span className="rounded-md bg-[#2A2110] px-2 py-1 font-mono text-xs text-amber-300" role="status">{label}</span>}
    <div className={`grid h-11 w-11 place-items-center rounded-full border-2 bg-[#121821] shadow-lg ${RING[state]}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <rect x="7" y="9" width="18" height="15" rx="5" fill="#E2E8F0" />
        <circle cx="12.5" cy="16" r="2" fill="#0B0F14" />
        <circle cx="19.5" cy="16" r="2" fill="#0B0F14" />
        <rect x="13" y="20" width="6" height="1.6" rx="0.8" fill={state === 'down' ? '#EF4444' : state === 'speaking' ? '#4ADE80' : '#64748B'} />
        <line x1="16" y1="9" x2="16" y2="5" stroke="#E2E8F0" strokeWidth="1.6" />
        <circle cx="16" cy="4.5" r="1.6" fill={state === 'reconnecting' || state === 'waiting' ? '#F5B841' : state === 'down' ? '#EF4444' : '#FF5D22'} />
      </svg>
    </div>
  </div>
);
