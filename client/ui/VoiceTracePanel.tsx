import React, { useState } from 'react';

export interface VoiceTraceEntry {
  id: string;
  timestamp: string;
  interimStream: string[];
  finalTranscript: string;
  normalizedText: string;
  routerJson: any;
  executedAction: string;
  latencies: {
    tCaptionMs: number | null; // Final to caption (<300ms)
    tNavMs: number | null;     // Final to navigation (<700ms)
    tProposedMs: number | null;// Final to proposal card (<900ms)
  };
  mode?: string;
  fastPath?: boolean;
  llmTelemetry?: any;
  planJson?: any;
  validationStatus?: 'PASS' | 'FAIL';
  validationErrors?: string[];
  fallbackReason?: string;
  /** Baat Pakki: the deal engine's own steps; overrides and unclear steps render amber */
  dealSteps?: Array<{ rule: string; detail: string; status: 'ok' | 'ambiguous' | 'override' | 'missing' }>;
}

interface VoiceTracePanelProps {
  traces: VoiceTraceEntry[];
  isOpen: boolean;
  onClose: () => void;
  onClear: () => void;
  onSendTypedCommand?: (cmd: string) => void;
}

export const VoiceTracePanel: React.FC<VoiceTracePanelProps> = ({
  traces,
  isOpen,
  onClose,
  onClear,
  onSendTypedCommand,
}) => {
  const [copied, setCopied] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [goldenSavedMsg, setGoldenSavedMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (typedInput.trim() && onSendTypedCommand) {
      onSendTypedCommand(typedInput.trim());
      setTypedInput('');
    }
  };

  const handleExportGolden = async (targetTrace?: VoiceTraceEntry) => {
    const trace = targetTrace || (traces.length > 0 ? traces[traces.length - 1] : null);
    if (!trace) return;

    const utterance = trace.finalTranscript || trace.normalizedText;
    if (!utterance) return;

    let expected_steps = trace.planJson?.steps;
    if (!expected_steps || !Array.isArray(expected_steps) || expected_steps.length === 0) {
      if (trace.executedAction) {
        expected_steps = [{ tool: trace.executedAction, args: trace.routerJson || {} }];
      } else {
        expected_steps = [{ tool: 'nav_screen', args: { screen: 'promises' } }];
      }
    }

    let category = 'write';
    const firstTool = expected_steps[0]?.tool || '';
    if (firstTool.startsWith('nav_')) category = 'nav';
    else if (firstTool.startsWith('read_')) category = 'read';
    else if (firstTool.startsWith('ui_') || firstTool.startsWith('settings_') || firstTool.startsWith('session_')) category = 'ui';
    else if (expected_steps.length > 1) category = 'compound';

    try {
      const res = await fetch('/api/eval/golden', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          utterance,
          language: trace.routerJson?.language || 'hi',
          category,
          expected_steps,
          needs_clarification: Boolean(trace.planJson?.needs_clarification),
          notes: `Exported from Voice Trace on ${new Date().toISOString()}`,
        }),
      });
      if (res.ok) {
        setGoldenSavedMsg('✓ Exported to golden.json');
        setTimeout(() => setGoldenSavedMsg(null), 3000);
      }
    } catch (e) {
      console.error('Failed to export trace as golden case', e);
    }
  };

  const handleCopy = () => {
    const jsonStr = JSON.stringify(traces, null, 2);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(jsonStr);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed top-14 right-4 z-50 w-[460px] max-w-[95vw] max-h-[85vh] bg-[#121214] text-[#E5E5E5] border border-[#27272A] rounded-md shadow-2xl flex flex-col font-mono text-xs overflow-hidden backdrop-blur-md">
      {/* Header */}
      <div className="p-3 bg-[#18181B] border-b border-[#27272A] flex justify-between items-center">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-semibold text-white tracking-wide uppercase text-xs">
            Voice Trace Diagnostics
          </span>
          <span className="text-xs text-zinc-500">({traces.length} events)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => handleExportGolden()}
            disabled={traces.length === 0}
            data-voice="trace-export-golden"
            className="px-2 py-1 bg-blue-950 hover:bg-blue-900 border border-blue-800 text-blue-200 text-xs rounded transition disabled:opacity-40"
          >
            {goldenSavedMsg || 'Export trace as golden case'}
          </button>
          <button
            onClick={handleCopy}
            data-voice="trace-export"
            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded transition"
          >
            {copied ? '✓ Copied' : 'JSON'}
          </button>
          <button
            onClick={onClear}
            data-voice="trace-clear"
            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 text-xs rounded transition"
          >
            Clear
          </button>
          <button
            onClick={onClose}
            data-voice="trace-close"
            className="text-zinc-400 hover:text-white px-1 text-sm leading-none"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Latency Threshold Reference Banner */}
      <div className="px-3 py-1.5 bg-[#1F1F23] border-b border-[#27272A] text-xs text-zinc-400 flex justify-between">
        <span>Target: Caption &lt;300ms</span>
        <span>Nav &lt;700ms</span>
        <span>Proposal &lt;900ms</span>
      </div>

      {/* Scrollable Trace Entries */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {traces.length === 0 ? (
          <div className="text-center py-8 text-zinc-600">
            No voice events captured yet. Speak or type a command to inspect live trace.
          </div>
        ) : (
          traces.slice(-10).reverse().map((trace, idx) => {
            const capOk = trace.latencies.tCaptionMs != null ? trace.latencies.tCaptionMs <= 300 : true;
            const navOk = trace.latencies.tNavMs != null ? trace.latencies.tNavMs <= 700 : true;
            const propOk = trace.latencies.tProposedMs != null ? trace.latencies.tProposedMs <= 900 : true;

            return (
              <div
                key={trace.id || idx}
                className="p-2.5 bg-[#18181B] border border-[#27272A] rounded space-y-2 text-xs"
              >
                {/* Time & Action */}
                <div className="flex justify-between items-center text-xs text-zinc-500 border-b border-zinc-800 pb-1">
                  <span>{new Date(trace.timestamp).toLocaleTimeString()}</span>
                  <div className="flex items-center gap-1.5">
                    {trace.mode && (
                      <span className={`px-1.5 py-0.2 rounded text-xs ${
                        trace.mode === 'ai'
                          ? 'bg-blue-950 text-blue-300 border border-blue-800'
                          : trace.mode === 'fast_path'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}>
                        {trace.fastPath ? 'FAST-PATH' : trace.mode.toUpperCase()}
                      </span>
                    )}
                    <span className="text-emerald-400 font-semibold">{trace.executedAction || 'ROUTED'}</span>
                  </div>
                </div>

                {/* Transcripts */}
                <div>
                  <span className="text-zinc-500 block text-xs">Final Transcript:</span>
                  <span className="text-zinc-100 font-medium select-all">"{trace.finalTranscript}"</span>
                </div>

                <div>
                  <span className="text-zinc-500 block text-xs">Normalized:</span>
                  <span className="text-zinc-400 select-all">"{trace.normalizedText}"</span>
                </div>

                {trace.dealSteps && trace.dealSteps.length > 0 && (
                  <ol className="space-y-0.5 text-xs" data-testid="trace-deal-steps">
                    {trace.dealSteps.map((st, k) => (
                      <li key={k} data-status={st.status} className={st.status === 'ok' ? 'text-zinc-300' : st.status === 'missing' ? 'text-zinc-500' : 'text-amber-400'}>
                        <span className="font-mono">{st.rule}</span>: {st.detail}
                      </li>
                    ))}
                  </ol>
                )}

                {/* AI Plan / LLM Telemetry */}
                {trace.llmTelemetry && (
                  <div className="p-1.5 bg-zinc-950 border border-zinc-800/80 rounded text-xs space-y-1">
                    <div className="flex justify-between text-zinc-400">
                      <span>Provider: <strong className="text-zinc-200">{trace.llmTelemetry.provider}</strong> ({trace.llmTelemetry.model})</span>
                      <span>Latency: <strong className="text-zinc-200">{trace.llmTelemetry.latency_ms}ms</strong> {trace.llmTelemetry.cached ? '(cache)' : ''}</span>
                    </div>
                    {trace.fallbackReason && (
                      <div className="text-amber-400">Fallback: {trace.fallbackReason}</div>
                    )}
                  </div>
                )}

                {/* LLM Plan JSON */}
                {trace.planJson && (
                  <details className="mt-1">
                    <summary className="text-xs text-blue-400 cursor-pointer hover:text-blue-300">
                      LLM Plan JSON ({trace.validationStatus || 'VALID'})
                    </summary>
                    <pre className="mt-1 p-1 bg-black text-xs text-zinc-300 rounded overflow-x-auto max-h-32">
                      {JSON.stringify(trace.planJson, null, 2)}
                    </pre>
                  </details>
                )}

                {/* Interim Stream Sample */}
                {trace.interimStream && trace.interimStream.length > 0 && (
                  <div>
                    <span className="text-zinc-500 block text-xs">Interim stream ({trace.interimStream.length} frames):</span>
                    <span className="text-zinc-400 text-xs truncate block">
                      {trace.interimStream.slice(-3).join(' → ')}
                    </span>
                  </div>
                )}

                {/* Latency Indicators */}
                <div className="grid grid-cols-3 gap-1 pt-1 text-xs">
                  <div className={`p-1 rounded ${capOk ? 'bg-zinc-900 text-zinc-300' : 'bg-red-950 text-red-300'}`}>
                    <span className="text-zinc-500 block">Caption</span>
                    <span className="font-bold">{trace.latencies.tCaptionMs != null ? `${trace.latencies.tCaptionMs}ms` : '—'}</span>
                  </div>
                  <div className={`p-1 rounded ${navOk ? 'bg-zinc-900 text-zinc-300' : 'bg-red-950 text-red-300'}`}>
                    <span className="text-zinc-500 block">Nav</span>
                    <span className="font-bold">{trace.latencies.tNavMs != null ? `${trace.latencies.tNavMs}ms` : '—'}</span>
                  </div>
                  <div className={`p-1 rounded ${propOk ? 'bg-zinc-900 text-zinc-300' : 'bg-red-950 text-red-300'}`}>
                    <span className="text-zinc-500 block">Proposal</span>
                    <span className="font-bold">{trace.latencies.tProposedMs != null ? `${trace.latencies.tProposedMs}ms` : '—'}</span>
                  </div>
                </div>

                {/* Router JSON summary */}
                <details className="mt-1">
                  <summary className="text-xs text-zinc-500 cursor-pointer hover:text-zinc-300">
                    Router JSON (intent: {trace.routerJson?.intent})
                  </summary>
                  <pre className="mt-1 p-1 bg-black text-xs text-zinc-300 rounded overflow-x-auto max-h-32">
                    {JSON.stringify(trace.routerJson, null, 2)}
                  </pre>
                </details>

                <div className="pt-1 flex justify-end">
                  <button
                    onClick={() => handleExportGolden(trace)}
                    data-voice="trace-export-golden"
                    className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-blue-300 border border-zinc-700 hover:border-blue-700 rounded text-xs transition"
                  >
                    + Export as golden case
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {/* Typed Command Input Form */}
      {onSendTypedCommand && (
        <form onSubmit={handleSubmit} className="p-2.5 bg-[#18181B] border-t border-[#27272A] flex gap-2">
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            data-voice="debug-input"
            placeholder="Type voice command (e.g. Sharma ji 2000 ka 1000 advance)..."
            className="flex-1 bg-[#09090B] border border-[#27272A] px-2.5 py-1.5 rounded text-white text-xs outline-none focus:border-zinc-500"
          />
          <button
            type="submit"
            data-voice="debug-send"
            className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-3 py-1.5 rounded text-xs font-semibold transition"
          >
            Send
          </button>
        </form>
      )}
    </div>
  );
};
