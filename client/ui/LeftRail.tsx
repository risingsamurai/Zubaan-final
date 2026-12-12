import React from 'react';
import { MODULE_REGISTRY } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

interface LeftRailProps {
  currentModule: string;
  onSelectModule: (id: string) => void;
  language?: string;
}

export const LeftRail: React.FC<LeftRailProps> = ({ currentModule, onSelectModule }) => {
  const visibleModules = MODULE_REGISTRY.filter((m) => m.id !== 'voice-test' && m.id !== 'checklist');

  return (
    <aside className="w-64 border-r border-[#0f3460] bg-[#16213e] flex flex-col justify-between p-3 hidden md:flex">
      <div className="space-y-1">
        <div className="px-3 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">
          {tx("Modules")}
        </div>
        {visibleModules.map((m) => {
          const isActive = currentModule === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onSelectModule(m.id)}
              data-voice={`nav-${m.id}`}
              className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex flex-col ${isActive
                ? 'bg-[#0f3460] text-white font-medium border-l-4 border-[#e94560]'
                : 'text-gray-300 hover:bg-[#1f4068]/50'
                }`}
            >
              <span className="text-sm">{m.labels.en}</span>
              <span className="text-xs text-gray-400 mt-0.5">{m.voiceHints.hinglish}</span>
            </button>
          );
        })}
      </div>

      <div className="p-3 bg-[#1a1a2e] rounded-lg border border-[#0f3460]">
        <p className="text-xs text-gray-400 font-medium">{tx("Shortcuts:")}</p>
        <p className="text-xs text-gray-300 mt-1">Ctrl+Space</p>
      </div>
    </aside>
  );
};
