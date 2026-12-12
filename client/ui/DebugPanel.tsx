import React, { useState } from 'react';
import type { RouterResult, SessionState } from '@zubaan/shared';

interface DebugPanelProps {
  sessionState: SessionState;
  transcript: string;
  interimTranscript: string;
  lastRouterResult: RouterResult | null;
  onSendTypedCommand: (cmd: string) => void;
  onClose: () => void;
}

export const DebugPanel: React.FC<DebugPanelProps> = ({
  sessionState,
  transcript,
  interimTranscript,
  lastRouterResult,
  onSendTypedCommand,
  onClose,
}) => {
  const [typedInput, setTypedInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (typedInput.trim()) {
      onSendTypedCommand(typedInput.trim());
      setTypedInput('');
    }
  };

  return (
    <div className="fixed bottom-0 right-0 w-96 max-h-[80vh] bg-[#1a1a2e] border-t border-l border-[#0f3460] p-4 text-xs font-mono text-gray-300 shadow-2xl flex flex-col z-50 overflow-hidden">
      <div className="flex justify-between items-center pb-2 border-b border-[#0f3460]">
        <span className="font-bold text-[#e94560]">DEBUG PANEL (?debug=1)</span>
        <button onClick={onClose} data-voice="debug-close" className="text-gray-400 hover:text-white">✕</button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3 py-3">
        <div>
          <span className="text-gray-500 block">Session State:</span>
          <span className="text-white font-bold">{sessionState}</span>
        </div>

        <div>
          <span className="text-gray-500 block">Live Interim:</span>
          <p className="bg-[#16213e] p-1.5 rounded text-amber-300">{interimTranscript || '(none)'}</p>
        </div>

        <div>
          <span className="text-gray-500 block">Last Final Transcript:</span>
          <p className="bg-[#16213e] p-1.5 rounded text-green-300">{transcript || '(none)'}</p>
        </div>

        {lastRouterResult && (
          <div>
            <span className="text-gray-500 block">Router Result:</span>
            <pre className="bg-[#16213e] p-2 rounded text-xs text-blue-300 overflow-x-auto">
              {JSON.stringify(lastRouterResult, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Typed-command box per spec section 18 */}
      <form onSubmit={handleSubmit} className="pt-2 border-t border-[#0f3460] flex gap-2">
        <input
          type="text"
          value={typedInput}
          onChange={(e) => setTypedInput(e.target.value)}
          data-voice="debug-input"
          placeholder="Type voice command..."
          className="flex-1 bg-[#16213e] border border-[#0f3460] px-2 py-1.5 rounded text-white text-xs outline-none focus:border-[#e94560]"
        />
        <button
          type="submit"
          data-voice="debug-send"
          className="bg-[#e94560] text-white px-3 py-1.5 rounded text-xs font-bold"
        >
          Send
        </button>
      </form>
    </div>
  );
};
