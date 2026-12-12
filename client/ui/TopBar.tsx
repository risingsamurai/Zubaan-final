import React from 'react';
import type { SessionState, Language } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

interface TopBarProps {
  state: SessionState;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onToggleDebug: () => void;
  debugMode: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  language,
  onLanguageChange,
  onToggleDebug,
  debugMode,
}) => {
  return (
    <header className="h-14 border-b border-[#0f3460] bg-[#16213e] px-4 flex items-center justify-between">
      <div className="flex items-center space-x-3">
        <span className="font-bold text-lg text-white tracking-wide">ZUBAAN</span>
        <span className="text-xs px-2 py-0.5 rounded bg-[#0f3460] text-gray-300">{tx("Voice-First")}</span>
      </div>

      <div className="flex items-center space-x-3">
        {/* State Badge */}
        <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-[#1a1a2e] border border-[#0f3460] text-xs">
          <span
            className={`w-2 h-2 rounded-full ${
              state === 'LISTENING'
                ? 'bg-green-500 animate-pulse'
                : state === 'SPEAKING'
                ? 'bg-[#e94560] animate-ping'
                : state === 'THINKING'
                ? 'bg-amber-400 animate-spin'
                : 'bg-gray-500'
            }`}
          />
          <span className="font-medium text-gray-200">{state}</span>
        </div>

        {/* Speech Provider Chip */}
        <span className="text-xs px-2 py-1 rounded bg-[#1a1a2e] border border-[#0f3460] text-gray-300">
          {tx("Provider: Browser")}
        </span>

        {/* Language Selector */}
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as Language)}
          data-voice="global-lang"
          className="bg-[#1a1a2e] border border-[#0f3460] text-gray-200 text-xs rounded px-2 py-1 outline-none focus:border-[#e94560]"
        >
          <option value="hi-IN">हिन्दी (Hindi)</option>
          <option value="en-IN">English</option>
          <option value="kn-IN">ಕನ್ನಡ (Kannada)</option>
          <option value="mr-IN">मराठी (Marathi)</option>
        </select>

        {/* Debug button */}
        <button
          onClick={onToggleDebug}
          data-voice="global-debug"
          className={`text-xs px-2 py-1 rounded border transition ${
            debugMode
              ? 'bg-[#e94560] border-[#e94560] text-white'
              : 'border-[#0f3460] text-gray-400 hover:text-white'
          }`}
        >
          {tx("Debug")}
        </button>
      </div>
    </header>
  );
};
