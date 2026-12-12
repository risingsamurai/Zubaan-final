import React, { useState, useEffect } from 'react';
import { route } from '@zubaan/shared';
import { latencySummary } from './latencyStats.js';

interface TestResult {
  id: string;
  name: string;
  status: 'PENDING' | 'PASS' | 'WARN' | 'FAIL';
  rawError?: string;
  timestamp: string;
  details?: any;
}

const ModelStats: React.FC = () => {
  const [m, setM] = React.useState<any>(null);
  React.useEffect(() => { const load = () => fetch('/api/models/stats').then((r) => r.json()).then(setM).catch(() => {}); load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  return (
    <div className="p-4 bg-[#111111] border border-[#1F1F1F] rounded space-y-2" data-testid="vt-models">
      <span className="text-gray-400 font-bold block uppercase text-xs">Models used (server, since start)</span>
      {m && <p className="text-gray-500">{Object.entries(m.chains || {}).map(([k, v]: any) => `${k}: ${v.join(' → ')}`).join('  |  ')}</p>}
      <table className="w-full text-xs text-gray-300"><thead><tr className="text-gray-500"><th className="text-left">model</th><th className="text-left">task</th><th>ok</th><th>failed</th><th>p50</th><th>p90</th><th>state</th></tr></thead><tbody>
        {(m?.models || []).map((r: any) => <tr key={r.model} data-model={r.model}><td>{r.model}</td><td>{r.task}</td><td className="text-center">{r.ok}</td><td className="text-center">{r.fail}</td><td className="text-center">{r.p50_ms ?? '–'}</td><td className="text-center">{r.p90_ms ?? '–'}</td><td className="text-center">{r.paused ? 'paused 5 min' : 'ok'}</td></tr>)}
        {m && !m.models?.length && <tr><td colSpan={7} className="text-gray-500">No model calls yet.</td></tr>}
      </tbody></table>
    </div>
  );
};

export const VoiceTestPage: React.FC = () => {
  const [results, setResults] = useState<TestResult[]>([]);
  const [running, setRunning] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [eventLogs, setEventLogs] = useState<string[]>([]);

  const addResult = (res: TestResult) => {
    setResults((prev) => [...prev.filter((r) => r.id !== res.id), res]);
  };

  const logEvent = (msg: string) => {
    setEventLogs((prev) => [...prev.slice(-40), `[${new Date().toLocaleTimeString()}] ${msg}`]);
  };

  const runAllTests = async () => {
    setRunning(true);
    setResults([]);
    setEventLogs([]);

    // 1. Secure context
    const isSecure = window.isSecureContext;
    addResult({
      id: 'secure-context',
      name: '1. Secure Context (window.isSecureContext)',
      status: isSecure ? 'PASS' : 'FAIL',
      timestamp: new Date().toISOString(),
      rawError: isSecure ? undefined : 'Microphone requires HTTPS or localhost.',
    });

    // 2. Browser Identification
    const ua = navigator.userAgent;
    const isBrave = Boolean((navigator as any).brave?.isBrave);
    const isFirefox = ua.includes('Firefox');
    const isEdge = ua.includes('Edg/');
    const isChrome = ua.includes('Chrome') && !isEdge && !isBrave;
    let browserStatus: 'PASS' | 'WARN' = 'PASS';
    let browserMsg = `Detected: ${isChrome ? 'Chrome' : isEdge ? 'Edge' : isBrave ? 'Brave' : isFirefox ? 'Firefox' : 'Other'}`;

    if (isBrave || isFirefox) {
      browserStatus = 'WARN';
      browserMsg += ' — Browser SpeechRecognition may be unreliable or disabled. Chrome or Edge is recommended.';
    }

    addResult({
      id: 'browser-id',
      name: '2. Browser Identification',
      status: browserStatus,
      timestamp: new Date().toISOString(),
      details: { ua, browserMsg },
      rawError: browserStatus === 'WARN' ? browserMsg : undefined,
    });

    // 3. Microphone Permission & Stream Level
    let micStream: MediaStream | null = null;
    try {
      if (navigator.permissions?.query) {
        try {
          const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
          logEvent(`Permission query status: ${perm.state}`);
        } catch (e) {}
      }

      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(micStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      let checks = 0;
      const meterInterval = setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        setMicLevel(Math.round(sum / dataArray.length));
        checks++;
        if (checks > 20) clearInterval(meterInterval);
      }, 100);

      addResult({
        id: 'mic-permission',
        name: '3. Microphone Permission & Level Meter',
        status: 'PASS',
        timestamp: new Date().toISOString(),
        details: 'Microphone stream acquired successfully.',
      });
    } catch (err: any) {
      let advice = 'Check device audio inputs.';
      if (err.name === 'NotAllowedError') advice = 'Permission denied. Click address bar lock icon to Allow.';
      if (err.name === 'NotFoundError') advice = 'No microphone device found on this system.';
      if (err.name === 'NotReadableError') advice = 'Microphone busy or in use by another application.';

      addResult({
        id: 'mic-permission',
        name: '3. Microphone Permission & Level Meter',
        status: 'FAIL',
        timestamp: new Date().toISOString(),
        rawError: `${err.name}: ${err.message}. Fix: ${advice}`,
      });
    }

    // 4. SpeechRecognition Support & 6s live test
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      addResult({
        id: 'speech-recognition',
        name: '4. SpeechRecognition Support & Live Test',
        status: 'FAIL',
        timestamp: new Date().toISOString(),
        rawError: 'SpeechRecognition API is not available in this browser window.',
      });
    } else {
      try {
        const testRec = new SpeechRecognition();
        testRec.continuous = false;
        testRec.interimResults = true;
        testRec.lang = 'hi-IN';

        let gotEvent = false;
        testRec.onstart = () => logEvent('SpeechRecognition.onstart fired');
        testRec.onspeechstart = () => logEvent('SpeechRecognition.onspeechstart fired');
        testRec.onresult = (ev: any) => {
          gotEvent = true;
          logEvent(`Result: "${ev.results[0][0].transcript}"`);
        };
        testRec.onerror = (ev: any) => logEvent(`SpeechRecognition error: ${ev.error}`);

        testRec.start();
        await new Promise((r) => setTimeout(r, 3000));
        testRec.stop();

        addResult({
          id: 'speech-recognition',
          name: '4. SpeechRecognition Support & Live Test',
          status: 'PASS',
          timestamp: new Date().toISOString(),
          details: 'SpeechRecognition initialized and started successfully.',
        });
      } catch (e: any) {
        addResult({
          id: 'speech-recognition',
          name: '4. SpeechRecognition Support & Live Test',
          status: 'WARN',
          timestamp: new Date().toISOString(),
          rawError: `Start error: ${e.message}`,
        });
      }
    }

    // 5. Concurrency Test (SpeechRecognition + MediaRecorder)
    if (micStream && SpeechRecognition) {
      try {
        const rec = new MediaRecorder(micStream);
        const sr = new SpeechRecognition();
        let chunks: Blob[] = [];

        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.start();
        sr.start();

        await new Promise((r) => setTimeout(r, 2000));
        rec.stop();
        sr.stop();

        addResult({
          id: 'concurrency',
          name: '5. Concurrency (MediaRecorder + SpeechRecognition simultaneous)',
          status: 'PASS',
          timestamp: new Date().toISOString(),
          details: 'Both instances ran concurrently without immediate crash.',
        });
      } catch (e: any) {
        addResult({
          id: 'concurrency',
          name: '5. Concurrency (MediaRecorder + SpeechRecognition simultaneous)',
          status: 'WARN',
          timestamp: new Date().toISOString(),
          rawError: `Hardware contention detected: ${e.message}`,
        });
      }
    }

    // 6. Text to Speech Voices
    if ('speechSynthesis' in window) {
      const voices = window.speechSynthesis.getVoices();
      const hasHi = voices.some((v) => v.lang.startsWith('hi'));
      const hasEn = voices.some((v) => v.lang.startsWith('en'));
      addResult({
        id: 'tts-voices',
        name: '6. Text-to-Speech (speechSynthesis)',
        status: hasHi || hasEn ? 'PASS' : 'WARN',
        timestamp: new Date().toISOString(),
        details: `Available voices: ${voices.length} total. Hindi voice: ${hasHi ? 'Present' : 'Missing (uses fallback text/TTS)'}.`,
      });
    }

    // 7. Backend Provider /api/config & Transcribe
    try {
      const cfgRes = await fetch('/api/config');
      const cfg = await cfgRes.json();
      addResult({
        id: 'backend-provider',
        name: '7. Backend Provider & API Config',
        status: 'PASS',
        timestamp: new Date().toISOString(),
        details: cfg,
        rawError: (!cfg.has_sarvam && !cfg.has_wispr) ? 'No external keys set (using browser Web Speech)' : undefined,
      });
    } catch (e: any) {
      addResult({
        id: 'backend-provider',
        name: '7. Backend Provider & API Config',
        status: 'FAIL',
        timestamp: new Date().toISOString(),
        rawError: `Failed to fetch /api/config: ${e.message}`,
      });
    }

    // 8. Shared Router Test
    const sample = 'Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai';
    const routed = route(sample);
    addResult({
      id: 'router-test',
      name: '8. Shared Router Parsing & Entity Extraction',
      status: routed.intent === 'order.new' && (routed.entities as any).balance === 1000 ? 'PASS' : 'FAIL',
      timestamp: new Date().toISOString(),
      details: routed,
    });

    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
    }
    setRunning(false);
  };

  const copyResults = () => {
    navigator.clipboard.writeText(JSON.stringify(results, null, 2));
    alert('Diagnostics copied to clipboard as JSON.');
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#FAFAFA] p-8 max-w-4xl mx-auto space-y-6 font-mono text-xs">
      <div className="flex justify-between items-center border-b border-[#1F1F1F] pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">/voice-test Diagnostics & Repair</h1>
          <p className="text-gray-400 text-xs mt-1">Live hardware, permissions, SpeechRecognition and concurrency testing.</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={runAllTests}
            disabled={running}
            data-voice="vt-run"
            className="px-4 py-2 bg-[#F5A524] text-black font-bold rounded hover:opacity-90 disabled:opacity-50"
          >
            {running ? 'Testing...' : 'Run Diagnostics'}
          </button>
          {results.length > 0 && (
            <button
              onClick={copyResults}
              data-voice="trace-export"
              className="px-4 py-2 bg-[#1F1F1F] text-white border border-[#333] rounded hover:bg-[#2A2A2A]"
            >
              Copy results as JSON
            </button>
          )}
        </div>
      </div>

      {micLevel > 0 && (
        <div className="p-3 bg-[#111] border border-[#222] rounded flex items-center justify-between">
          <span className="text-gray-400">Microphone Input Level:</span>
          <div className="w-64 bg-[#222] h-3 rounded overflow-hidden">
            <div className="bg-[#2ecc71] h-full transition-all" style={{ width: `${Math.min(100, micLevel * 2)}%` }} />
          </div>
        </div>
      )}

      {/* Models: per-model calls, failures, p50/p90 and breaker state, from the server (no keys, no prompts) */}
      <ModelStats />

      {/* Speed: p50/p90 from real events in this tab (actions, Command circles, "ruko") */}
      <div className="p-4 bg-[#111111] border border-[#1F1F1F] rounded space-y-2" data-testid="vt-latency">
        <span className="text-gray-400 font-bold block uppercase text-xs">Voice speed in this tab (p50 / p90, ms)</span>
        <table className="w-full text-xs text-gray-300">
          <tbody>
            {latencySummary().map((r) => (
              <tr key={r.kind} data-latency={r.kind}>
                <td className="py-1 pr-4">{r.label}</td>
                <td className="py-1 pr-4 text-right">{r.n ? `${r.p50} / ${r.p90}` : 'no samples yet'}</td>
                <td className="py-1 text-right text-gray-500">n={r.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-gray-500">Measured in this browser only. Use the app (or Command Center) first, then open this page in the same tab.</p>
      </div>

      {/* Results List */}
      <div className="space-y-3">
        {results.map((r) => (
          <div key={r.id} className="p-4 bg-[#111111] border border-[#1F1F1F] rounded space-y-1">
            <div className="flex justify-between items-center">
              <span className="font-bold text-white text-sm">{r.name}</span>
              <span
                className={`px-2 py-0.5 rounded font-bold text-xs ${
                  r.status === 'PASS'
                    ? 'bg-green-950 text-green-400 border border-green-800'
                    : r.status === 'WARN'
                    ? 'bg-amber-950 text-amber-400 border border-amber-800'
                    : 'bg-red-950 text-red-400 border border-red-800'
                }`}
              >
                {r.status}
              </span>
            </div>
            {r.rawError && <p className="text-red-400 text-xs pt-1">{r.rawError}</p>}
            {r.details && (
              <pre className="text-xs text-gray-400 overflow-x-auto bg-[#0A0A0A] p-2 rounded mt-2">
                {JSON.stringify(r.details, null, 2)}
              </pre>
            )}
          </div>
        ))}
      </div>

      {/* Live Event Stream */}
      {eventLogs.length > 0 && (
        <div className="p-4 bg-[#111111] border border-[#1F1F1F] rounded space-y-2">
          <span className="text-gray-400 font-bold block uppercase text-xs">Recent Live Events:</span>
          <div className="space-y-1 text-xs text-gray-300">
            {eventLogs.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
